import type { FastifyPluginAsync } from "fastify";

import { sessionCookieName } from "../auth/auth-contract.js";
import type { AuthRepository } from "../auth/auth-repository.js";
import type { ApiError } from "../tickets/ticket-contract.js";
import {
  markTicketUpdateReadBodySchema,
  ticketUpdateDetailsResponseSchema,
  ticketUpdateErrorSchemas,
  ticketUpdateListQuerySchema,
  ticketUpdateListResponseSchema,
  ticketUpdateParamsSchema,
  type MarkTicketUpdateReadBody,
  type TicketUpdateDetails,
  type TicketUpdateList,
  type TicketUpdateListQuery,
  type TicketUpdateParams
} from "./ticket-update-contract.js";
import {
  InvalidTicketUpdateCursorError,
  type TicketUpdateRepository
} from "./ticket-update-repository.js";

interface TicketUpdateRoutesOptions {
  authRepository: AuthRepository;
  updateRepository: TicketUpdateRepository;
}

const authenticationRequired: ApiError = {
  error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
};

const updateNotFound: ApiError = {
  error: { code: "NOT_FOUND", message: "The ticket update was not found" }
};

function toDetails(
  details: NonNullable<Awaited<ReturnType<TicketUpdateRepository["getDetails"]>>>
): TicketUpdateDetails {
  return {
    ...details,
    solutions: details.solutions.map((solution) => ({
      ...solution,
      createdAt: solution.createdAt.toISOString()
    })),
    statusChange: details.statusChange
      ? { ...details.statusChange, createdAt: details.statusChange.createdAt.toISOString() }
      : null,
    seenThrough: details.seenThrough?.toISOString() ?? null
  };
}

export const ticketUpdateRoutes: FastifyPluginAsync<TicketUpdateRoutesOptions> = async (
  app,
  { authRepository, updateRepository }
) => {
  async function currentUser(request: { cookies: Record<string, string | undefined> }) {
    const token = request.cookies[sessionCookieName];
    return token ? authRepository.findUserBySession(token) : null;
  }

  app.get<{ Querystring: TicketUpdateListQuery; Reply: TicketUpdateList | ApiError }>(
    "/api/ticket-updates",
    {
      schema: {
        querystring: ticketUpdateListQuerySchema,
        response: { 200: ticketUpdateListResponseSchema, ...ticketUpdateErrorSchemas }
      }
    },
    async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.status(401).send(authenticationRequired);

      reply.header("cache-control", "private, no-store");
      let result;
      try {
        result = await updateRepository.listActive(user.id, {
          limit: request.query.limit ?? 20,
          ...(request.query.cursor ? { cursor: request.query.cursor } : {})
        });
      } catch (error) {
        if (error instanceof InvalidTicketUpdateCursorError) {
          return reply.status(400).send({
            error: {
              code: "VALIDATION_ERROR",
              message: "The ticket update cursor is invalid"
            }
          });
        }
        throw error;
      }
      return {
        tickets: result.updates.map((update) => ({
          ...update,
          latestActivityAt: update.latestActivityAt.toISOString()
        })),
        nextCursor: result.nextCursor
      };
    }
  );

  app.get<{ Params: TicketUpdateParams; Reply: TicketUpdateDetails | ApiError }>(
    "/api/ticket-updates/:ticketId",
    {
      schema: {
        params: ticketUpdateParamsSchema,
        response: { 200: ticketUpdateDetailsResponseSchema, ...ticketUpdateErrorSchemas }
      }
    },
    async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.status(401).send(authenticationRequired);

      const details = await updateRepository.getDetails(user.id, request.params.ticketId);
      if (!details) return reply.status(404).send(updateNotFound);

      reply.header("cache-control", "private, no-store");
      return toDetails(details);
    }
  );

  app.post<{
    Params: TicketUpdateParams;
    Body: MarkTicketUpdateReadBody;
  }>(
    "/api/ticket-updates/:ticketId/read",
    {
      schema: {
        params: ticketUpdateParamsSchema,
        body: markTicketUpdateReadBodySchema,
        response: { 204: { type: "null" }, ...ticketUpdateErrorSchemas }
      }
    },
    async (request, reply) => {
      const user = await currentUser(request);
      if (!user) return reply.status(401).send(authenticationRequired);

      const updated = await updateRepository.markRead(
        user.id,
        request.params.ticketId,
        new Date(request.body.seenThrough)
      );
      if (!updated) return reply.status(404).send(updateNotFound);

      return reply.status(204).send();
    }
  );
};
