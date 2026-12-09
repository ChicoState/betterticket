import { randomUUID } from "node:crypto";

import type { FastifyPluginAsync, FastifyRequest } from "fastify";
import { fileTypeFromBuffer } from "file-type";
import sharp from "sharp";

import type { AttachmentStorage } from "../attachments/attachment-storage.js";
import { sessionCookieName } from "../auth/auth-contract.js";
import type { AuthRepository } from "../auth/auth-repository.js";
import { apiErrorResponseSchema, type ApiError } from "../tickets/ticket-contract.js";
import {
  avatarParamsSchema,
  editableProfileResponseSchema,
  isValidProfile,
  normalizeProfileInput,
  profileInputSchema,
  type EditableProfile,
  type ProfileInput
} from "./profile-contract.js";
import type { ProfileRepository } from "./profile-repository.js";

interface ProfileRoutesOptions {
  authRepository: AuthRepository;
  profileRepository: ProfileRepository;
  avatarStorage: AttachmentStorage;
}

const authRequired: ApiError = {
  error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
};
const invalidProfile: ApiError = {
  error: { code: "VALIDATION_ERROR", message: "Profile details are invalid" }
};
const invalidAvatar: ApiError = {
  error: { code: "AVATAR_INVALID", message: "Choose a PNG, JPEG, or WebP image under 2 MiB" }
};
const avatarLimitBytes = 2 * 1024 * 1024;

async function readAvatar(request: FastifyRequest): Promise<Buffer> {
  if (!request.isMultipart()) throw new Error("Avatar upload must be multipart");
  let image: Buffer | null = null;
  for await (const part of request.parts({
    limits: { fields: 0, files: 1, fileSize: avatarLimitBytes, parts: 1 }
  })) {
    if (part.type !== "file" || part.fieldname !== "avatar" || image) {
      throw new Error("Invalid avatar field");
    }
    const uploaded = await part.toBuffer();
    const detected = await fileTypeFromBuffer(uploaded);
    if (!detected || !["image/png", "image/jpeg", "image/webp"].includes(detected.mime)) {
      throw new Error("Unsupported avatar image");
    }
    image = uploaded;
  }
  if (!image) throw new Error("Avatar image is missing");
  return sharp(image, { limitInputPixels: 16_000_000 })
    .rotate()
    .resize({ width: 512, height: 512, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
}

export const profileRoutes: FastifyPluginAsync<ProfileRoutesOptions> = async (
  app,
  { authRepository, profileRepository, avatarStorage }
) => {
  async function userId(request: { cookies: Record<string, string | undefined> }) {
    const token = request.cookies[sessionCookieName];
    return token ? (await authRepository.findUserBySession(token))?.id : null;
  }

  app.get<{ Reply: EditableProfile | ApiError }>(
    "/api/profile",
    { schema: { response: { 200: editableProfileResponseSchema, 401: apiErrorResponseSchema } } },
    async (request, reply) => {
      const ownerId = await userId(request);
      if (!ownerId) return reply.status(401).send(authRequired);
      const profile = await profileRepository.findOwn(ownerId);
      if (!profile) return reply.status(401).send(authRequired);
      return reply.header("cache-control", "private, no-store").send(profile);
    }
  );

  app.put<{ Body: ProfileInput; Reply: EditableProfile | ApiError }>(
    "/api/profile",
    {
      config: { rateLimit: { max: 20, timeWindow: "1 minute" } },
      schema: {
        body: profileInputSchema,
        response: {
          200: editableProfileResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          429: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const ownerId = await userId(request);
      if (!ownerId) return reply.status(401).send(authRequired);
      const input = normalizeProfileInput(request.body);
      if (!isValidProfile(input)) return reply.status(400).send(invalidProfile);
      const profile = await profileRepository.updateOwn(ownerId, input);
      if (!profile) return reply.status(401).send(authRequired);
      return reply.header("cache-control", "private, no-store").send(profile);
    }
  );

  app.put<{ Reply: EditableProfile | ApiError }>(
    "/api/profile/avatar",
    {
      config: { rateLimit: { max: 10, timeWindow: "1 minute" } },
      schema: {
        response: {
          200: editableProfileResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          413: apiErrorResponseSchema,
          429: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const ownerId = await userId(request);
      if (!ownerId) return reply.status(401).send(authRequired);
      let image: Buffer;
      try {
        image = await readAvatar(request);
      } catch (error) {
        if (
          error instanceof app.multipartErrors.RequestFileTooLargeError ||
          error instanceof app.multipartErrors.FilesLimitError ||
          error instanceof app.multipartErrors.PartsLimitError
        ) {
          return reply.status(413).send({
            error: { code: "AVATAR_TOO_LARGE", message: "Profile pictures must be under 2 MiB" }
          });
        }
        return reply.status(400).send(invalidAvatar);
      }

      const id = randomUUID();
      const objectKey = `avatars/${randomUUID()}`;
      await avatarStorage.put(objectKey, image, "image/webp");
      let previousKey: string | null;
      try {
        previousKey = await profileRepository.replaceAvatar(ownerId, id, objectKey);
      } catch (error) {
        await avatarStorage.delete(objectKey).catch(() => undefined);
        throw error;
      }
      if (previousKey) await avatarStorage.delete(previousKey).catch(() => undefined);
      const profile = await profileRepository.findOwn(ownerId);
      if (!profile) return reply.status(401).send(authRequired);
      return reply.header("cache-control", "private, no-store").send(profile);
    }
  );

  app.delete<{ Reply: EditableProfile | ApiError }>(
    "/api/profile/avatar",
    { schema: { response: { 200: editableProfileResponseSchema, 401: apiErrorResponseSchema } } },
    async (request, reply) => {
      const ownerId = await userId(request);
      if (!ownerId) return reply.status(401).send(authRequired);
      const previousKey = await profileRepository.removeAvatar(ownerId);
      if (previousKey) await avatarStorage.delete(previousKey).catch(() => undefined);
      const profile = await profileRepository.findOwn(ownerId);
      if (!profile) return reply.status(401).send(authRequired);
      return reply.header("cache-control", "private, no-store").send(profile);
    }
  );

  app.get<{ Params: { id: string } }>(
    "/api/avatars/:id",
    { schema: { params: avatarParamsSchema, response: { 404: apiErrorResponseSchema } } },
    async (request, reply) => {
      const objectKey = await profileRepository.findAvatar(request.params.id);
      const image = objectKey ? await avatarStorage.get(objectKey) : null;
      if (!image)
        return reply
          .status(404)
          .send({ error: { code: "NOT_FOUND", message: "Profile picture was not found" } });
      return reply
        .header("content-type", "image/webp")
        .header("content-length", image.contentLength)
        .header("cache-control", "no-store")
        .header("content-security-policy", "default-src 'none'; sandbox")
        .send(image.body);
    }
  );
};
