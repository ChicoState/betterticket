import { ticketVoteRoutes } from "./ticket-vote-route.js";
import { replyVoteRoutes } from "./reply-vote-route.js";
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from "fastify";

import type { AiAnalysisRepository } from "../ai/ai-analysis-repository.js";
import {
  aiAnalysisFeedbackBodySchema,
  aiAnalysisResponseSchema,
  toAiAnalysisResponse,
  type AiAnalysisFeedbackInput,
  type AiAnalysisResponse
} from "../ai/ai-analysis-contract.js";
import type { AiAnalysisProvider } from "../ai/ai-provider.js";
import {
  attachmentContentParamsSchema,
  attachmentContentQuerySchema,
  attachmentListParamsSchema,
  attachmentListResponseSchema,
  type AttachmentContentParams,
  type AttachmentList,
  type AttachmentListParams
} from "../attachments/attachment-contract.js";
import type { AttachmentStorage } from "../attachments/attachment-storage.js";
import { AttachmentValidationError } from "../attachments/attachment-validation.js";
import {
  AttachmentLimitError,
  cleanupAttachments,
  parseTicketMultipart,
  storeAttachments
} from "../attachments/attachment-upload.js";
import type { ValidatedAttachment } from "../attachments/attachment-validation.js";

import { sessionCookieName, type AuthenticatedUser } from "../auth/auth-contract.js";
import type { AuthRepository } from "../auth/auth-repository.js";
import { requireTechnician } from "../auth/require-technician.js";
import {
  apiErrorResponseSchema,
  createReplyBodySchema,
  createTicketBodySchema,
  endorseReplyBodySchema,
  endorsementUpdateResponseSchema,
  normalizeCreateTicketInput,
  parseTicketSearch,
  replyEndorsementParamsSchema,
  replyListLimit,
  replyListResponseSchema,
  replyResponseSchema,
  assignTechnicianBodySchema,
  ticketAssignmentParamsSchema,
  solutionSearchBodySchema,
  solutionSearchResponseSchema,
  ticketListLimit,
  ticketListQuerySchema,
  ticketListResponseSchema,
  ticketHistoryResponseSchema,
  ticketParamsSchema,
  ticketResponseSchema,
  updateTicketReplyStatusBodySchema,
  updateTicketPriorityBodySchema,
  updateTicketStatusBodySchema,
  type ApiError,
  type CreateReplyInput,
  type EndorseReplyInput,
  type EndorsementUpdate,
  type AssignTechnicianInput,
  type CreateTicketInput,
  type Reply,
  type ReplyEndorsementParams,
  type ReplyList,
  type PublicSolution,
  type Ticket,
  type TicketAssignmentParams,
  type TicketList,
  type TicketHistory,
  type TicketListQuery,
  type TicketParams,
  type UpdateTicketReplyStatusInput,
  type UpdateTicketPriorityInput,
  type UpdateTicketStatusInput
} from "./ticket-contract.js";
import type {
  NewAttachmentRecord,
  ReplyRecord,
  TicketRecord,
  TicketRepository,
  TicketViewer
} from "./ticket-repository.js";
import { canAccessTicket } from "./ticket-access.js";

interface TicketRoutesOptions {
  authRepository: AuthRepository;
  ticketRepository: TicketRepository;
  aiAnalysisRepository?: AiAnalysisRepository;
  aiAnalysisProvider?: AiAnalysisProvider | null;
  attachmentStorage: AttachmentStorage;
}

function toTicket(ticket: TicketRecord, viewer: TicketViewer | null): Ticket {
  return {
    id: ticket.id,
    title: ticket.title,
    description: ticket.description,
    setup: ticket.setup,
    additionalInformation: ticket.additionalInformation,
    status: ticket.status,
    replyStatus: ticket.replyStatus ?? "OPEN",
    canManageReplyStatus: ticket.creatorUserId != null && ticket.creatorUserId === viewer?.id,
    priority: ticket.priority,
    visibility: ticket.visibility,
    canReply: canAccessTicket(ticket, viewer) && ticket.replyStatus !== "CLOSED",
    assignedTechnicianId: ticket.assignedTechnicianId,
    assignedTechnicianName: ticket.assignedTechnicianId
      ? (ticket.assignedTechnicianName ?? null)
      : null,
    createdByName: ticket.createdByName,
    ...(ticket.createdByProfile === undefined ? {} : { createdByProfile: ticket.createdByProfile }),
    createdAt: ticket.createdAt.toISOString(),
    updatedAt: ticket.updatedAt.toISOString()
  };
}

async function currentUser(
  request: { cookies: Record<string, string | undefined> },
  authRepository: AuthRepository
) {
  const token = request.cookies[sessionCookieName];
  return token ? authRepository.findUserBySession(token) : null;
}

const authenticationRequired: ApiError = {
  error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
};

/** Users resolved by a write route's session check, so its handler reuses the same lookup. */
const sessionUsers = new WeakMap<FastifyRequest, AuthenticatedUser>();

function sessionUser(request: FastifyRequest): AuthenticatedUser {
  const user = sessionUsers.get(request);
  if (!user) {
    throw new Error("A write route ran without its session check");
  }
  return user;
}

function toReply(reply: ReplyRecord, viewer: TicketViewer | null): Reply {
  return {
    id: reply.id,
    ticketId: reply.ticketId,
    kind: reply.kind,
    body: reply.body,
    createdByName: reply.createdByName,
    ...(reply.createdByProfile === undefined ? {} : { createdByProfile: reply.createdByProfile }),
    createdAt: reply.createdAt.toISOString(),
    upvotes: reply.upvotes,
    downvotes: reply.downvotes,
    userVote: reply.userVote,
    endorsements: reply.endorsements.map((endorsement) => ({
      id: endorsement.id,
      technicianName: endorsement.technicianName,
      notes: endorsement.notes,
      createdAt: endorsement.createdAt.toISOString(),
      updatedAt: endorsement.updatedAt.toISOString(),
      isOwn: viewer?.id === endorsement.technicianId
    }))
  };
}

const ticketNotFound: ApiError = {
  error: {
    code: "NOT_FOUND",
    message: "The ticket was not found"
  }
};

const replyNotFound: ApiError = {
  error: {
    code: "NOT_FOUND",
    message: "The reply was not found"
  }
};

export const ticketRoutes: FastifyPluginAsync<TicketRoutesOptions> = async (
  app,
  { authRepository, ticketRepository, aiAnalysisRepository, aiAnalysisProvider, attachmentStorage }
) => {
  await app.register(replyVoteRoutes, { authRepository, ticketRepository });
  await app.register(ticketVoteRoutes, { authRepository, ticketRepository });

  app.post<{ Body: { query: string }; Reply: { solutions: PublicSolution[] } | ApiError }>(
    "/api/tickets/solutions/search",
    {
      schema: {
        body: solutionSearchBodySchema,
        response: {
          200: solutionSearchResponseSchema,
          400: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request) => {
      const query = request.body.query.trim();
      return { solutions: await ticketRepository.searchPublicSolutions(query, query ? 20 : 5) };
    }
  );
  /** Runs before body and parameter validation so signed-out callers learn nothing about input. */
  async function requireSession(request: FastifyRequest, reply: FastifyReply) {
    const user = await currentUser(request, authRepository);
    if (!user) {
      return reply.status(401).send(authenticationRequired);
    }
    sessionUsers.set(request, user);
  }

  app.post<{ Body: CreateTicketInput; Reply: Ticket | ApiError }>(
    "/api/tickets",
    {
      schema: {
        body: createTicketBodySchema,
        response: {
          201: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      },
      preValidation: async (request, reply) => {
        await requireSession(request, reply);
        if (reply.sent || !request.isMultipart()) {
          return;
        }

        try {
          const parsed = await parseTicketMultipart(request);
          request.body = parsed.input as CreateTicketInput;
          (
            request as typeof request & { validatedAttachments: ValidatedAttachment[] }
          ).validatedAttachments = parsed.attachments;
        } catch (error) {
          if (
            error instanceof AttachmentLimitError ||
            error instanceof app.multipartErrors.RequestFileTooLargeError ||
            error instanceof app.multipartErrors.FilesLimitError ||
            error instanceof app.multipartErrors.PartsLimitError
          ) {
            return reply.status(413).send({
              error: {
                code: "ATTACHMENT_LIMIT_EXCEEDED",
                message: "Attachment limits were exceeded"
              }
            });
          }
          if (error instanceof AttachmentValidationError) {
            return reply.status(400).send({
              error: { code: "ATTACHMENT_INVALID", message: error.message }
            });
          }
          throw error;
        }
      }
    },
    async (request, reply) => {
      const user = sessionUser(request);
      const input = normalizeCreateTicketInput(request.body);
      const attachments =
        (request as typeof request & { validatedAttachments?: ValidatedAttachment[] })
          .validatedAttachments ?? [];
      const uploadedMetadata: NewAttachmentRecord[] = await storeAttachments(
        attachmentStorage,
        attachments
      );
      let ticket: TicketRecord;
      try {
        ticket = await ticketRepository.create(input, user, uploadedMetadata);
      } catch (error) {
        await cleanupAttachments(attachmentStorage, uploadedMetadata);
        throw error;
      }

      if (aiAnalysisRepository) {
        try {
          const content = aiAnalysisProvider ? await aiAnalysisProvider.generate(ticket) : null;
          await aiAnalysisRepository.save(ticket.id, content);
        } catch {
          // AI is best-effort. A provider or persistence failure must not lose a ticket.
          try {
            await aiAnalysisRepository.save(ticket.id, null);
          } catch {
            // Keep the ticket response successful even if the unavailable marker cannot be saved.
          }
        }
      }

      return reply.status(201).send(toTicket(ticket, user));
    }
  );

  const attachmentNotFound: ApiError = {
    error: { code: "NOT_FOUND", message: "The attachment was not found" }
  };

  app.get<{ Params: AttachmentListParams; Reply: AttachmentList | ApiError }>(
    "/api/tickets/:ticketId/attachments",
    {
      schema: {
        params: attachmentListParamsSchema,
        response: {
          200: attachmentListResponseSchema,
          400: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const viewer = await currentUser(request, authRepository);
      const ticket = await ticketRepository.findById(request.params.ticketId);
      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(attachmentNotFound);
      }
      if (!ticketRepository.listAttachments) {
        throw new Error("Attachment repository is unavailable");
      }
      const attachments = await ticketRepository.listAttachments(ticket.id);
      return reply.status(200).send({
        attachments: attachments.map((attachment) => ({
          id: attachment.id,
          fileName: attachment.fileName,
          contentType: attachment.contentType,
          sizeBytes: attachment.sizeBytes,
          createdAt: attachment.createdAt.toISOString()
        }))
      });
    }
  );

  app.get<{
    Params: AttachmentContentParams;
    Querystring: { preview?: "true" };
  }>(
    "/api/tickets/:ticketId/attachments/:attachmentId",
    {
      schema: {
        params: attachmentContentParamsSchema,
        querystring: attachmentContentQuerySchema,
        response: {
          400: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const viewer = await currentUser(request, authRepository);
      const ticket = await ticketRepository.findById(request.params.ticketId);
      if (!ticket || !canAccessTicket(ticket, viewer) || !ticketRepository.findAttachment) {
        return reply.status(404).send(attachmentNotFound);
      }
      const attachment = await ticketRepository.findAttachment(
        ticket.id,
        request.params.attachmentId
      );
      if (!attachment) {
        return reply.status(404).send(attachmentNotFound);
      }
      const isImage = attachment.contentType.startsWith("image/");
      if (request.query.preview === "true" && !isImage) {
        return reply.status(400).send({
          error: { code: "VALIDATION_ERROR", message: "This attachment cannot be previewed" }
        });
      }
      const stored = await attachmentStorage.get(attachment.objectKey);
      if (!stored) {
        return reply.status(404).send(attachmentNotFound);
      }

      const disposition = request.query.preview === "true" ? "inline" : "attachment";
      const asciiName = attachment.fileName.replace(/[^A-Za-z0-9._-]/g, "_");
      const encodedName = encodeURIComponent(attachment.fileName).replace(
        /['*]/g,
        (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`
      );
      return reply
        .header("content-type", attachment.contentType)
        .header("content-length", stored.contentLength)
        .header(
          "content-disposition",
          `${disposition}; filename="${asciiName}"; filename*=UTF-8''${encodedName}`
        )
        .header("cache-control", "private, no-store")
        .header("content-security-policy", "default-src 'none'; sandbox")
        .header("vary", "Cookie")
        .send(stored.body);
    }
  );

  app.patch<{
    Params: TicketAssignmentParams;
    Body: UpdateTicketStatusInput;
    Reply: Ticket | ApiError;
  }>(
    "/api/tickets/:ticketId/status",
    {
      schema: {
        params: ticketAssignmentParamsSchema,
        body: updateTicketStatusBodySchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      const result = await ticketRepository.updateStatus(
        request.params.ticketId,
        request.body.status,
        access.user.id
      );

      if (result.type === "ticket-not-found") {
        return reply.status(404).send(ticketNotFound);
      }
      if (result.type === "invalid-transition") {
        return reply.status(400).send({
          error: {
            code: "INVALID_STATUS_TRANSITION",
            message: "Technicians can only advance a ticket one stage, up to resolved"
          }
        });
      }

      return reply.status(200).send(toTicket(result.ticket, access.user));
    }
  );

  app.patch<{
    Params: TicketAssignmentParams;
    Body: UpdateTicketPriorityInput;
    Reply: Ticket | ApiError;
  }>(
    "/api/tickets/:ticketId/priority",
    {
      schema: {
        params: ticketAssignmentParamsSchema,
        body: updateTicketPriorityBodySchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      const result = await ticketRepository.updatePriority(
        request.params.ticketId,
        request.body.priority
      );
      if (result.type === "ticket-not-found") {
        return reply.status(404).send(ticketNotFound);
      }

      return reply.status(200).send(toTicket(result.ticket, access.user));
    }
  );

  app.get<{ Querystring: TicketListQuery; Reply: TicketList | ApiError }>(
    "/api/tickets",
    {
      schema: {
        querystring: ticketListQuerySchema,
        response: {
          200: ticketListResponseSchema,
          400: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      reply.header("cache-control", "private, no-store");
      const search = parseTicketSearch(request.query.q, request.query.match);
      if (search && search.terms.length === 0) {
        return { tickets: [] };
      }

      const viewer = await currentUser(request, authRepository);
      const tickets = (
        await ticketRepository.listRecent(
          request.query.limit ?? ticketListLimit,
          viewer,
          request.query.sort,
          search ?? undefined,
          request.query.status
        )
      ).filter((ticket) => canAccessTicket(ticket, viewer));
      const states = await ticketRepository.listTicketVotes(
        tickets.map((ticket) => ticket.id),
        viewer?.id
      );
      const votesByTicket = new Map(states.map(({ ticketId, ...votes }) => [ticketId, votes]));
      return {
        tickets: tickets.map((ticket) => {
          const votes = votesByTicket.get(ticket.id);
          if (!votes) throw new Error("Listed ticket votes could not be read");
          return { ...toTicket(ticket, viewer), votes };
        })
      };
    }
  );

  app.get<{ Reply: TicketHistory | ApiError }>(
    "/api/tickets/history",
    {
      schema: {
        response: {
          200: ticketHistoryResponseSchema,
          401: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const user = await currentUser(request, authRepository);
      if (!user) {
        return reply.status(401).send({
          error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
        });
      }
      if (!ticketRepository.listByCreator) {
        throw new Error("Ticket history repository is not configured");
      }

      reply.header("cache-control", "private, no-store");
      const tickets = await ticketRepository.listByCreator(user.id, ticketListLimit);
      return { tickets: tickets.map((ticket) => toTicket(ticket, user)) };
    }
  );

  app.get<{ Params: TicketParams; Reply: Ticket | ApiError }>(
    "/api/tickets/:id",
    {
      schema: {
        params: ticketParamsSchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const ticket = await ticketRepository.findById(request.params.id);
      const viewer = await currentUser(request, authRepository);

      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(ticketNotFound);
      }

      return toTicket(ticket, viewer);
    }
  );

  app.get<{ Params: TicketParams; Reply: AiAnalysisResponse | ApiError }>(
    "/api/tickets/:id/ai-analysis",
    {
      schema: {
        params: ticketParamsSchema,
        response: {
          200: aiAnalysisResponseSchema,
          400: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const ticket = await ticketRepository.findById(request.params.id);
      const viewer = await currentUser(request, authRepository);
      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(ticketNotFound);
      }

      const result = aiAnalysisRepository
        ? await aiAnalysisRepository.findByTicketId(ticket.id, viewer?.id)
        : { analysis: null, feedback: { helpfulCount: 0, notHelpfulCount: 0, userFeedback: null } };
      reply.header("cache-control", "private, no-store");
      return toAiAnalysisResponse(result.analysis, result.feedback);
    }
  );

  app.post<{
    Params: TicketParams;
    Body: AiAnalysisFeedbackInput;
    Reply: AiAnalysisResponse | ApiError;
  }>(
    "/api/tickets/:id/ai-analysis/feedback",
    {
      schema: {
        params: ticketParamsSchema,
        body: aiAnalysisFeedbackBodySchema,
        response: {
          200: aiAnalysisResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          503: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const viewer = await currentUser(request, authRepository);
      if (!viewer) {
        return reply.status(401).send({
          error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
        });
      }
      const ticket = await ticketRepository.findById(request.params.id);
      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(ticketNotFound);
      }
      if (!aiAnalysisRepository) {
        return reply.status(503).send({
          error: { code: "AI_UNAVAILABLE", message: "AI feedback is temporarily unavailable" }
        });
      }

      const feedback = await aiAnalysisRepository.setFeedback(
        ticket.id,
        viewer.id,
        request.body.helped
      );
      const result = await aiAnalysisRepository.findByTicketId(ticket.id, viewer.id);
      return toAiAnalysisResponse(result.analysis, {
        ...feedback,
        userFeedback: request.body.helped
      });
    }
  );

  app.get<{ Params: TicketParams; Reply: ReplyList | ApiError }>(
    "/api/tickets/:id/replies",
    {
      schema: {
        params: ticketParamsSchema,
        response: {
          200: replyListResponseSchema,
          400: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const ticket = await ticketRepository.findById(request.params.id);
      const viewer = await currentUser(request, authRepository);

      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(ticketNotFound);
      }

      reply.header("cache-control", "private, no-store");
      const replies = await ticketRepository.listRecentReplies(
        ticket.id,
        replyListLimit,
        viewer?.id
      );

      return { replies: replies.map((stored) => toReply(stored, viewer)) };
    }
  );

  app.post<{ Params: TicketParams; Body: CreateReplyInput; Reply: Reply | ApiError }>(
    "/api/tickets/:id/replies",
    {
      schema: {
        params: ticketParamsSchema,
        body: createReplyBodySchema,
        response: {
          201: replyResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          409: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      },
      preValidation: requireSession
    },
    async (request, reply) => {
      const viewer = sessionUser(request);
      const ticket = await ticketRepository.findById(request.params.id);

      if (!ticket || !canAccessTicket(ticket, viewer)) {
        return reply.status(404).send(ticketNotFound);
      }

      const result = await ticketRepository.createReply(
        ticket.id,
        request.body.body.trim(),
        request.body.kind ?? "COMMENT",
        { id: viewer.id, name: viewer.name }
      );

      if (result.type === "ticket-not-found") {
        return reply.status(404).send(ticketNotFound);
      }
      if (result.type === "ticket-closed") {
        return reply.status(409).send({
          error: { code: "TICKET_CLOSED", message: "This ticket is closed to new replies" }
        });
      }

      return reply.status(201).send(toReply(result.reply, viewer));
    }
  );

  app.patch<{
    Params: TicketParams;
    Body: UpdateTicketReplyStatusInput;
    Reply: Ticket | ApiError;
  }>(
    "/api/tickets/:id/reply-status",
    {
      schema: {
        params: ticketParamsSchema,
        body: updateTicketReplyStatusBodySchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const token = request.cookies[sessionCookieName];
      const user = token ? await authRepository.findUserBySession(token) : null;

      if (!user) {
        return reply.status(401).send({
          error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
        });
      }

      const result = await ticketRepository.updateReplyStatus!(
        request.params.id,
        user.id,
        request.body.replyStatus
      );
      if (result.type === "ticket-not-found") {
        return reply.status(404).send(ticketNotFound);
      }
      if (result.type === "not-owner") {
        return reply.status(403).send({
          error: { code: "FORBIDDEN", message: "Only the ticket owner can change reply status" }
        });
      }

      return reply.status(200).send(toTicket(result.ticket, user));
    }
  );

  app.post<{ Params: TicketParams; Reply: Ticket | ApiError }>(
    "/api/tickets/:id/complete",
    {
      schema: {
        params: ticketParamsSchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const user = await currentUser(request, authRepository);
      if (!user) {
        return reply.status(401).send({
          error: { code: "AUTHENTICATION_REQUIRED", message: "Authentication is required" }
        });
      }
      if (!ticketRepository.completeTicket) {
        throw new Error("Ticket completion is not supported by this repository");
      }

      const result = await ticketRepository.completeTicket(request.params.id, user.id);
      if (result.type === "ticket-not-found") {
        return reply.status(404).send(ticketNotFound);
      }
      if (result.type === "not-owner") {
        return reply.status(403).send({
          error: { code: "FORBIDDEN", message: "Only the ticket owner can confirm completion" }
        });
      }
      if (result.type === "invalid-transition") {
        return reply.status(400).send({
          error: {
            code: "INVALID_STATUS_TRANSITION",
            message: "Only a resolved ticket can be confirmed as completed"
          }
        });
      }

      return reply.status(200).send(toTicket(result.ticket, user));
    }
  );

  app.put<{
    Params: ReplyEndorsementParams;
    Body: EndorseReplyInput;
    Reply: EndorsementUpdate | ApiError;
  }>(
    "/api/tickets/:ticketId/replies/:replyId/endorsement",
    {
      schema: {
        params: replyEndorsementParamsSchema,
        body: endorseReplyBodySchema,
        response: {
          200: endorsementUpdateResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      const ticket = await ticketRepository.findById(request.params.ticketId);
      if (!ticket || !canAccessTicket(ticket, access.user)) {
        return reply.status(404).send(ticketNotFound);
      }

      const notes = request.body.notes?.trim() || null;
      const result = await ticketRepository.endorseReply(
        ticket.id,
        request.params.replyId,
        access.user.id,
        { notes, markResolved: request.body.markResolved ?? false }
      );

      if (result.type === "reply-not-found") {
        return reply.status(404).send(replyNotFound);
      }
      if (result.type === "not-a-solution") {
        return reply.status(400).send({
          error: { code: "NOT_A_SOLUTION", message: "Only suggested solutions can be endorsed" }
        });
      }
      if (result.type === "invalid-transition") {
        return reply.status(400).send({
          error: {
            code: "INVALID_STATUS_TRANSITION",
            message: "Only an in-progress ticket can be marked resolved"
          }
        });
      }

      return reply.status(200).send({
        reply: toReply(result.reply, access.user),
        ticket: toTicket(result.ticket, access.user)
      });
    }
  );

  app.delete<{ Params: ReplyEndorsementParams }>(
    "/api/tickets/:ticketId/replies/:replyId/endorsement",
    {
      schema: {
        params: replyEndorsementParamsSchema,
        response: {
          204: { type: "null" },
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      const ticket = await ticketRepository.findById(request.params.ticketId);
      if (!ticket || !canAccessTicket(ticket, access.user)) {
        return reply.status(404).send(ticketNotFound);
      }

      const result = await ticketRepository.withdrawEndorsement(
        ticket.id,
        request.params.replyId,
        access.user.id
      );

      if (result.type === "endorsement-not-found") {
        return reply.status(404).send({
          error: { code: "NOT_FOUND", message: "The endorsement was not found" }
        });
      }

      return reply.status(204).send();
    }
  );

  app.patch<{
    Params: TicketAssignmentParams;
    Body: AssignTechnicianInput;
    Reply: Ticket | ApiError;
  }>(
    "/api/tickets/:ticketId/assignment",
    {
      schema: {
        params: ticketAssignmentParamsSchema,
        body: assignTechnicianBodySchema,
        response: {
          200: ticketResponseSchema,
          400: apiErrorResponseSchema,
          401: apiErrorResponseSchema,
          403: apiErrorResponseSchema,
          404: apiErrorResponseSchema,
          500: apiErrorResponseSchema
        }
      }
    },
    async (request, reply) => {
      const access = await requireTechnician(authRepository, request);
      if (access.type === "denied") {
        return reply.status(access.statusCode).send(access.body);
      }

      const result = await ticketRepository.assignTechnician(
        request.params.ticketId,
        request.body.assignedTechnicianId,
        access.user.id
      );

      if (result.type === "ticket-not-found") {
        return reply.status(404).send({
          error: { code: "TICKET_NOT_FOUND", message: "The ticket was not found" }
        });
      }
      if (result.type === "invalid-technician") {
        return reply.status(400).send({
          error: { code: "INVALID_TECHNICIAN", message: "The selected technician is invalid" }
        });
      }

      return reply.status(200).send(toTicket(result.ticket, access.user));
    }
  );
};
