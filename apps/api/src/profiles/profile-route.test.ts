import { Readable } from "node:stream";

import sharp from "sharp";
import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../app.js";
import type { AttachmentStorage } from "../attachments/attachment-storage.js";
import type { AuthRepository } from "../auth/auth-repository.js";
import type { NotificationRepository } from "../notifications/notification-repository.js";
import type { SettingsRepository } from "../settings/settings-repository.js";
import type { TicketRepository } from "../tickets/ticket-repository.js";
import type { EditableProfile } from "./profile-contract.js";
import type { ProfileRepository } from "./profile-repository.js";

const ownerId = "bb97588e-0e8b-49e1-980b-4b9207121898";
const session = { cookie: "betterticket_session=valid" };
const initialProfile: EditableProfile = {
  name: "Uma User",
  aboutMe: null,
  contactEmail: null,
  contactPhone: null,
  publishEmail: false,
  publishPhone: false,
  avatarUrl: null
};

const authRepository: AuthRepository = {
  createSession: vi.fn(),
  findUserBySession: async (token) =>
    token === "valid" ? { id: ownerId, name: "Uma User", username: "uma", role: "USER" } : null,
  deleteSession: vi.fn(),
  createUser: vi.fn(),
  setUserRole: vi.fn(),
  listTechnicians: vi.fn()
};
const ticketRepository = {} as TicketRepository;
const notificationRepository = {} as NotificationRepository;
const settingsRepository = {} as SettingsRepository;

function multipart(image: Buffer) {
  const boundary = "betterticket-profile-test";
  return {
    headers: { ...session, "content-type": `multipart/form-data; boundary=${boundary}` },
    payload: Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="avatar"; filename="photo.png"\r\nContent-Type: image/png\r\n\r\n`
      ),
      image,
      Buffer.from(`\r\n--${boundary}--\r\n`)
    ])
  };
}

describe("profile routes", () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];
  afterEach(async () => Promise.all(apps.splice(0).map((app) => app.close())));

  function setup() {
    let profile = { ...initialProfile };
    let avatarId: string | null = null;
    let avatarKey: string | null = null;
    const objects = new Map<string, Buffer>();
    const storage: AttachmentStorage = {
      put: vi.fn(async (key, body) => {
        objects.set(key, body);
      }),
      get: vi.fn(async (key) => {
        const body = objects.get(key);
        return body
          ? { body: Readable.from(body), contentLength: body.length, contentType: "image/webp" }
          : null;
      }),
      delete: vi.fn(async (key) => {
        objects.delete(key);
      })
    };
    const repository: ProfileRepository = {
      findOwn: vi.fn(async (userId) => (userId === ownerId ? profile : null)),
      updateOwn: vi.fn(async (userId, input) => {
        if (userId !== ownerId) return null;
        profile = { ...profile, ...input };
        return profile;
      }),
      findAvatar: vi.fn(async (id) => (id === avatarId ? avatarKey : null)),
      replaceAvatar: vi.fn(async (_userId, id, key) => {
        const previous = avatarKey;
        avatarId = id;
        avatarKey = key;
        profile = { ...profile, avatarUrl: `/api/avatars/${id}` };
        return previous;
      }),
      removeAvatar: vi.fn(async () => {
        const previous = avatarKey;
        avatarId = null;
        avatarKey = null;
        profile = { ...profile, avatarUrl: null };
        return previous;
      })
    };
    const app = buildApp({
      authRepository,
      ticketRepository,
      notificationRepository,
      settingsRepository,
      profileRepository: repository,
      attachmentStorage: storage,
      logger: false
    });
    apps.push(app);
    return { app, repository, storage, objects };
  }

  it("requires a session and rejects owner injection", async () => {
    const { app, repository } = setup();
    expect((await app.inject({ method: "GET", url: "/api/profile" })).statusCode).toBe(401);
    const response = await app.inject({
      method: "PUT",
      url: "/api/profile",
      headers: session,
      payload: { ...initialProfile, userId: "other" }
    });
    expect(response.statusCode).toBe(400);
    expect(repository.updateOwn).not.toHaveBeenCalled();
  });

  it("normalizes and saves profile data only for the session owner", async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: "PUT",
      url: "/api/profile",
      headers: session,
      payload: {
        name: "  Uma Changed  ",
        aboutMe: "  Hello  ",
        contactEmail: "  Uma@Example.com  ",
        contactPhone: " +1 555 123 4567 ",
        publishEmail: true,
        publishPhone: false
      }
    });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      name: "Uma Changed",
      aboutMe: "Hello",
      contactEmail: "uma@example.com",
      publishEmail: true
    });
    expect(repository.updateOwn).toHaveBeenCalledWith(
      ownerId,
      expect.objectContaining({ name: "Uma Changed" })
    );
  });

  it("rejects publishing an empty contact field", async () => {
    const { app, repository } = setup();
    const response = await app.inject({
      method: "PUT",
      url: "/api/profile",
      headers: session,
      payload: { ...initialProfile, publishPhone: true }
    });
    expect(response.statusCode).toBe(400);
    expect(repository.updateOwn).not.toHaveBeenCalled();
  });

  it("transforms, serves, replaces, and removes the active avatar", async () => {
    const { app, storage, objects } = setup();
    const image = await sharp({
      create: { width: 800, height: 600, channels: 3, background: "red" }
    })
      .png()
      .toBuffer();
    const first = await app.inject({
      method: "PUT",
      url: "/api/profile/avatar",
      ...multipart(image)
    });
    expect(first.statusCode).toBe(200);
    const firstUrl = first.json<EditableProfile>().avatarUrl!;
    const served = await app.inject({ method: "GET", url: firstUrl });
    expect(served.statusCode).toBe(200);
    expect(served.headers["content-type"]).toContain("image/webp");
    expect((await sharp(served.rawPayload).metadata()).width).toBe(512);
    const second = await app.inject({
      method: "PUT",
      url: "/api/profile/avatar",
      ...multipart(image)
    });
    expect(second.statusCode).toBe(200);
    expect((await app.inject({ method: "GET", url: firstUrl })).statusCode).toBe(404);
    expect(objects.size).toBe(1);
    const removed = await app.inject({
      method: "DELETE",
      url: "/api/profile/avatar",
      headers: session
    });
    expect(removed.json<EditableProfile>().avatarUrl).toBeNull();
    expect(objects.size).toBe(0);
    expect(storage.delete).toHaveBeenCalledTimes(2);
  });

  it("rejects a non-image upload", async () => {
    const { app, storage } = setup();
    const response = await app.inject({
      method: "PUT",
      url: "/api/profile/avatar",
      ...multipart(Buffer.from("not an image"))
    });
    expect(response.statusCode).toBe(400);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it("removes an uploaded object when avatar persistence fails", async () => {
    const { app, repository, objects } = setup();
    vi.mocked(repository.replaceAvatar).mockRejectedValueOnce(new Error("database unavailable"));
    const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: "blue" } })
      .png()
      .toBuffer();
    const response = await app.inject({
      method: "PUT",
      url: "/api/profile/avatar",
      ...multipart(image)
    });
    expect(response.statusCode).toBe(500);
    expect(objects.size).toBe(0);
  });
});
