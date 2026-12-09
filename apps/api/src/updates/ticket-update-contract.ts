import { publicProfileResponseSchema, type PublicProfile } from "../profiles/profile-contract.js";
import {
  apiErrorResponseSchema,
  ticketPriorities,
  ticketStatuses,
  type ApiError,
  type TicketPriority,
  type TicketStatus
} from "../tickets/ticket-contract.js";

export const activeTicketStatuses = ["OPEN", "UNDER_REVIEW", "IN_PROGRESS", "RESOLVED"] as const;
export const ticketUpdateDefaultLimit = 20;
export const ticketUpdateMaxLimit = 50;

export interface TicketUpdateSummary {
  ticketId: string;
  title: string;
  status: TicketStatus;
  priority: TicketPriority;
  latestActivityAt: string;
  newSolutionCount: number;
  newCommentCount: number;
  hasStatusChange: boolean;
  createdByName?: string | null;
  createdByProfile?: PublicProfile | null;
}

export interface TicketUpdateList {
  tickets: TicketUpdateSummary[];
  nextCursor: string | null;
}

export interface TicketUpdateDetails {
  ticketId: string;
  solutions: Array<{
    id: string;
    body: string;
    createdByName: string | null;
    createdByProfile?: PublicProfile | null;
    createdAt: string;
  }>;
  statusChange: {
    previousStatus: TicketStatus;
    newStatus: TicketStatus;
    createdAt: string;
  } | null;
  newCommentCount: number;
  seenThrough: string | null;
}

export interface TicketUpdateListQuery {
  cursor?: string;
  limit?: number;
}

export interface TicketUpdateParams {
  ticketId: string;
}

export interface MarkTicketUpdateReadBody {
  seenThrough: string;
}

const summarySchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "ticketId",
    "title",
    "status",
    "priority",
    "latestActivityAt",
    "newSolutionCount",
    "newCommentCount",
    "hasStatusChange"
  ],
  properties: {
    ticketId: { type: "string", format: "uuid" },
    title: { type: "string" },
    status: { type: "string", enum: ticketStatuses },
    priority: { type: "string", enum: ticketPriorities },
    latestActivityAt: { type: "string", format: "date-time" },
    newSolutionCount: { type: "integer", minimum: 0 },
    newCommentCount: { type: "integer", minimum: 0 },
    hasStatusChange: { type: "boolean" },
    createdByName: { type: ["string", "null"] },
    createdByProfile: { anyOf: [publicProfileResponseSchema, { type: "null" }] }
  }
} as const;

export const ticketUpdateListQuerySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    cursor: { type: "string", minLength: 1, maxLength: 500 },
    limit: {
      type: "integer",
      minimum: 1,
      maximum: ticketUpdateMaxLimit,
      default: ticketUpdateDefaultLimit
    }
  }
} as const;

export const ticketUpdateListResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tickets", "nextCursor"],
  properties: {
    tickets: { type: "array", maxItems: ticketUpdateMaxLimit, items: summarySchema },
    nextCursor: { type: ["string", "null"] }
  }
} as const;

export const ticketUpdateParamsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ticketId"],
  properties: { ticketId: { type: "string", format: "uuid" } }
} as const;

export const ticketUpdateDetailsResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ticketId", "solutions", "statusChange", "newCommentCount", "seenThrough"],
  properties: {
    ticketId: { type: "string", format: "uuid" },
    solutions: {
      type: "array",
      maxItems: 200,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "body", "createdByName", "createdAt"],
        properties: {
          id: { type: "string", format: "uuid" },
          body: { type: "string" },
          createdByName: { type: ["string", "null"] },
          createdByProfile: { anyOf: [publicProfileResponseSchema, { type: "null" }] },
          createdAt: { type: "string", format: "date-time" }
        }
      }
    },
    statusChange: {
      type: ["object", "null"],
      additionalProperties: false,
      required: ["previousStatus", "newStatus", "createdAt"],
      properties: {
        previousStatus: { type: "string", enum: ticketStatuses },
        newStatus: { type: "string", enum: ticketStatuses },
        createdAt: { type: "string", format: "date-time" }
      }
    },
    newCommentCount: { type: "integer", minimum: 0 },
    seenThrough: { type: ["string", "null"], format: "date-time" }
  }
} as const;

export const markTicketUpdateReadBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["seenThrough"],
  properties: { seenThrough: { type: "string", format: "date-time" } }
} as const;

export const ticketUpdateErrorSchemas = {
  400: apiErrorResponseSchema,
  401: apiErrorResponseSchema,
  404: apiErrorResponseSchema,
  500: apiErrorResponseSchema
} as const satisfies Record<number, unknown>;

export type TicketUpdateError = ApiError;
