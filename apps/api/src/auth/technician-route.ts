import type { FastifyPluginAsync } from "fastify";

import {
  technicianListResponseSchema,
  type ApiError,
  type TechnicianList
} from "./auth-contract.js";
import type { AuthRepository } from "./auth-repository.js";
import { requireTechnician } from "./require-technician.js";
import { apiErrorResponseSchema } from "../tickets/ticket-contract.js";

interface TechnicianRoutesOptions {
  authRepository: AuthRepository;
}

/** Lets technicians see who they can assign a ticket to. */
export const technicianRoutes: FastifyPluginAsync<TechnicianRoutesOptions> = async (
  app,
  { authRepository }
) => {
  app.get<{ Reply: TechnicianList | ApiError }>(
    "/api/technicians",
    {
      schema: {
        response: {
          200: technicianListResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "private, no-store");
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      return reply.status(200).send({ technicians: await authRepository.listTechnicians() });
    }
  );
};
