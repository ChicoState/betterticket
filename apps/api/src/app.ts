import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyServerOptions } from "fastify";

import {
  unavailableAttachmentStorage,
  type AttachmentStorage
} from "./attachments/attachment-storage.js";

import { authRoutes } from "./auth/auth-route.js";
import type { AuthRepository } from "./auth/auth-repository.js";
import type { AiAnalysisRepository } from "./ai/ai-analysis-repository.js";
import type { AiAnalysisProvider } from "./ai/ai-provider.js";
import type { NotificationRepository } from "./notifications/notification-repository.js";
import { notificationRoutes } from "./notifications/notification-route.js";
import type { SettingsRepository } from "./settings/settings-repository.js";
import { settingsRoutes } from "./settings/settings-route.js";
import { technicianRoutes } from "./auth/technician-route.js";
import { ticketRoutes } from "./tickets/ticket-route.js";
import type { TicketRepository } from "./tickets/ticket-repository.js";
import {
  unavailableTicketUpdateRepository,
  type TicketUpdateRepository
} from "./updates/ticket-update-repository.js";
import { ticketUpdateRoutes } from "./updates/ticket-update-route.js";
import { profileRoutes } from "./profiles/profile-route.js";
import type { ProfileRepository } from "./profiles/profile-repository.js";

interface BuildAppOptions {
  authRepository: AuthRepository;
  ticketRepository: TicketRepository;
  aiAnalysisRepository?: AiAnalysisRepository;
  aiAnalysisProvider?: AiAnalysisProvider | null;
  notificationRepository: NotificationRepository;
  settingsRepository: SettingsRepository;
  profileRepository?: ProfileRepository;
  attachmentStorage?: AttachmentStorage;
  updateRepository?: TicketUpdateRepository;
  logger?: FastifyServerOptions["logger"];
}

export function buildApp({
  authRepository,
  ticketRepository,
  aiAnalysisRepository,
  aiAnalysisProvider,
  notificationRepository,
  settingsRepository,
  profileRepository,
  attachmentStorage = unavailableAttachmentStorage,
  updateRepository = unavailableTicketUpdateRepository,
  logger = true
}: BuildAppOptions) {
  const app = Fastify({
    logger,
    ajv: {
      customOptions: {
        removeAdditional: false
      }
    }
  });

  app.addHook("onSend", async (_request, reply) => {
    void reply
      .header("x-content-type-options", "nosniff")
      .header("x-frame-options", "DENY")
      .header("referrer-policy", "no-referrer");
  });

  app.setErrorHandler((error, request, reply) => {
    if (typeof error === "object" && error !== null && "validation" in error && error.validation) {
      const isTicketCreation =
        request.method === "POST" && request.routeOptions.url === "/api/tickets";
      return reply.status(400).send({
        error: {
          code: "VALIDATION_ERROR",
          message: isTicketCreation ? "Ticket details are invalid" : "Request details are invalid"
        }
      });
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "statusCode" in error &&
      error.statusCode === 429
    ) {
      const isRegistration = request.method === "POST" && request.routeOptions.url === "/api/users";
      const isSettings = request.routeOptions.url?.startsWith("/api/settings") ?? false;
      const isProfile = request.routeOptions.url?.startsWith("/api/profile") ?? false;
      return reply.status(429).send({
        error: {
          code: "RATE_LIMITED",
          message: isRegistration
            ? "Too many account-creation attempts"
            : isSettings
              ? "Too many settings updates"
              : isProfile
                ? "Too many profile updates"
                : "Too many login attempts"
        }
      });
    }

    const errorDetails =
      process.env.NODE_ENV === "production"
        ? { errorType: error instanceof Error ? error.name : "UnknownError" }
        : error instanceof Error
          ? { errorName: error.name, errorMessage: error.message, errorStack: error.stack }
          : { errorName: "UnknownError", errorMessage: String(error) };
    request.log.error(errorDetails, "request failed");
    const isTicketRequest = request.routeOptions.url?.startsWith("/api/tickets") ?? false;
    return reply.status(500).send({
      error: {
        code: "INTERNAL_ERROR",
        message: isTicketRequest
          ? "The ticket request could not be completed"
          : "The request could not be completed"
      }
    });
  });

  void app.register(cookie);
  void app.register(multipart);
  void app.register(rateLimit, { global: false });
  void app.register(authRoutes, { authRepository });
  void app.register(technicianRoutes, { authRepository });
  void app.register(ticketRoutes, {
    authRepository,
    ticketRepository,
    aiAnalysisRepository,
    aiAnalysisProvider,
    attachmentStorage
  });
  void app.register(notificationRoutes, { authRepository, notificationRepository });
  void app.register(ticketUpdateRoutes, { authRepository, updateRepository });
  void app.register(settingsRoutes, { authRepository, settingsRepository });
  if (profileRepository) {
    void app.register(profileRoutes, {
      authRepository,
      profileRepository,
      avatarStorage: attachmentStorage
    });
  }

  return app;
}
