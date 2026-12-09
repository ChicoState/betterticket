import { voteStateResponseSchema } from "./vote-contract.js";
import { publicProfileResponseSchema, type PublicProfile } from "../profiles/profile-contract.js";
export const ticketStatuses = [
  "OPEN",
  "UNDER_REVIEW",
  "IN_PROGRESS",
  "RESOLVED",
  "COMPLETED"
] as const;

export type TicketStatus = (typeof ticketStatuses)[number];

export const ticketReplyStatuses = ["OPEN", "CLOSED"] as const;

export type TicketReplyStatus = (typeof ticketReplyStatuses)[number];

export const ticketPriorities = ["LOW", "MEDIUM", "HIGH"] as const;

export type TicketPriority = (typeof ticketPriorities)[number];

export const ticketSorts = ["votes", "newest", "priority", "popular"] as const;

export type TicketSort = (typeof ticketSorts)[number];

/**
 * Technicians may move a ticket one stage forward or back (ADR-021), but never into or out of
 * `COMPLETED`; the owner confirms completion.
 */
export function canTechnicianChangeStatus(from: TicketStatus, to: TicketStatus): boolean {
  const step = ticketStatuses.indexOf(to) - ticketStatuses.indexOf(from);
  return from !== "COMPLETED" && to !== "COMPLETED" && Math.abs(step) === 1;
}

/** Only the ticket's creator confirms completion, and only once a technician has resolved it. */
export function canOwnerCompleteTicket(from: TicketStatus): boolean {
  return from === "RESOLVED";
}

export const ticketVisibilities = ["PUBLIC", "AUTHENTICATED", "PRIVATE"] as const;
export type TicketVisibility = (typeof ticketVisibilities)[number];

export interface CreateTicketInput {
  title: string;
  description: string;
  setup: string;
  additionalInformation?: string;
  postAnonymously?: boolean;
  priority?: TicketPriority;
  visibility?: TicketVisibility;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  setup: string;
  additionalInformation: string | null;
  status: TicketStatus;
  replyStatus: TicketReplyStatus;
  canManageReplyStatus: boolean;
  priority: TicketPriority;
  visibility: TicketVisibility;
  canReply: boolean;
  assignedTechnicianId: string | null;
  assignedTechnicianName: string | null;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: string;
  updatedAt: string;
}

export interface TicketAssignmentParams {
  ticketId: string;
}

export interface AssignTechnicianInput {
  assignedTechnicianId: string | null;
}

export interface UpdateTicketReplyStatusInput {
  replyStatus: TicketReplyStatus;
}

export interface UpdateTicketStatusInput {
  status: TicketStatus;
}

export interface UpdateTicketPriorityInput {
  priority: TicketPriority;
}

const requiredText = (maxLength: number) => ({
  type: "string",
  minLength: 1,
  maxLength,
  pattern: "\\S"
});

export const createTicketBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "description", "setup"],
  properties: {
    title: requiredText(160),
    description: requiredText(5_000),
    setup: requiredText(3_000),
    additionalInformation: requiredText(3_000),
    postAnonymously: { type: "boolean" },
    priority: { type: "string", enum: ticketPriorities },
    visibility: { type: "string", enum: ticketVisibilities }
  }
} as const;

export const ticketResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "title",
    "description",
    "setup",
    "additionalInformation",
    "status",
    "replyStatus",
    "canManageReplyStatus",
    "priority",
    "visibility",
    "canReply",
    "assignedTechnicianId",
    "assignedTechnicianName",
    "createdByName",
    "createdAt",
    "updatedAt"
  ],
  properties: {
    id: { type: "string", format: "uuid" },
    title: { type: "string" },
    description: { type: "string" },
    setup: { type: "string" },
    additionalInformation: { type: ["string", "null"] },
    status: { type: "string", enum: ticketStatuses },
    replyStatus: { type: "string", enum: ticketReplyStatuses },
    canManageReplyStatus: { type: "boolean" },
    priority: { type: "string", enum: ticketPriorities },
    visibility: { type: "string", enum: ticketVisibilities },
    canReply: { type: "boolean" },
    assignedTechnicianId: { type: ["string", "null"], format: "uuid" },
    assignedTechnicianName: { type: ["string", "null"] },
    createdByName: { type: ["string", "null"] },
    createdByProfile: { anyOf: [publicProfileResponseSchema, { type: "null" }] },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" }
  }
} as const;

export const ticketListLimit = 100;

export interface TicketHistory {
  tickets: Ticket[];
}

export const ticketHistoryResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tickets"],
  properties: {
    tickets: {
      type: "array",
      maxItems: ticketListLimit,
      items: ticketResponseSchema
    }
  }
} as const;

export interface TicketList {
  tickets: Array<
    Ticket & { votes: { upvotes: number; downvotes: number; userVote: -1 | 1 | null } }
  >;
}

export const ticketListResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["tickets"],
  properties: {
    tickets: {
      type: "array",
      maxItems: ticketListLimit,
      items: {
        ...ticketResponseSchema,
        required: [...ticketResponseSchema.required, "votes"],
        properties: { ...ticketResponseSchema.properties, votes: voteStateResponseSchema }
      }
    }
  }
} as const;

export const ticketSearchMaxLength = 200;
export const ticketSearchMaxTerms = 8;
export const ticketSearchMatches = ["all", "any"] as const;

export type TicketSearchMatch = (typeof ticketSearchMatches)[number];

const ticketStatusFilters = ["open", "closed"] as const;
export type TicketStatusFilter = (typeof ticketStatusFilters)[number];

export interface TicketListQuery {
  status?: TicketStatusFilter;
  sort?: TicketSort;
  q?: string;
  match?: TicketSearchMatch;
  limit?: number;
}

export const ticketListQuerySchema = {
  type: "object",
  properties: {
    status: { type: "string", enum: ticketStatusFilters },
    sort: { type: "string", enum: ticketSorts, default: "votes" },
    q: { type: "string", maxLength: ticketSearchMaxLength },
    match: { type: "string", enum: ticketSearchMatches, default: "all" },
    limit: { type: "integer", minimum: 1, maximum: ticketListLimit, default: ticketListLimit }
  }
} as const;

/** Lower-case search terms and how they combine: every term (`all`) or at least one (`any`). */
export interface TicketSearch {
  terms: string[];
  match: TicketSearchMatch;
}

const similarTicketMinTermLength = 3;

// Words too common in ticket titles to say anything about which tickets are similar.
const similarTicketStopWords = new Set([
  "and",
  "are",
  "but",
  "can",
  "cannot",
  "does",
  "for",
  "from",
  "has",
  "have",
  "how",
  "its",
  "not",
  "the",
  "this",
  "that",
  "was",
  "when",
  "will",
  "with",
  "won't",
  "wont"
]);

/**
 * Turns the `q` query parameter into search terms. Returns `null` when there is no search text.
 * In `any` mode, short and common words are dropped, so the result may have no terms; such a
 * search matches nothing.
 */
export function parseTicketSearch(
  q: string | undefined,
  match: TicketSearchMatch = "all"
): TicketSearch | null {
  const words = (q ?? "").toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return null;
  }

  const usable =
    match === "any"
      ? words.filter(
          (word) => word.length >= similarTicketMinTermLength && !similarTicketStopWords.has(word)
        )
      : words;

  return { terms: [...new Set(usable)].slice(0, ticketSearchMaxTerms), match };
}

export interface TicketParams {
  id: string;
}

export const ticketParamsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: {
    id: { type: "string", format: "uuid" }
  }
} as const;

export const updateTicketReplyStatusBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["replyStatus"],
  properties: {
    replyStatus: { type: "string", enum: ticketReplyStatuses }
  }
} as const;

export const replyKinds = ["SOLUTION", "COMMENT"] as const;
export type ReplyKind = (typeof replyKinds)[number];

export interface CreateReplyInput {
  body: string;
  kind?: ReplyKind;
}

export interface Endorsement {
  id: string;
  technicianName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  isOwn: boolean;
}

export interface Reply {
  upvotes: number;
  downvotes: number;
  userVote: -1 | 1 | null;
  id: string;
  ticketId: string;
  kind: ReplyKind;
  body: string;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: string;
  endorsements: Endorsement[];
}

export const createReplyBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["body"],
  properties: {
    body: requiredText(5_000),
    kind: { type: "string", enum: replyKinds }
  }
} as const;

export const endorsementResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id", "technicianName", "notes", "createdAt", "updatedAt", "isOwn"],
  properties: {
    id: { type: "string", format: "uuid" },
    technicianName: { type: "string" },
    notes: { type: ["string", "null"] },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" },
    isOwn: { type: "boolean" }
  }
} as const;

export const replyResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "ticketId",
    "kind",
    "body",
    "createdByName",
    "createdAt",
    "endorsements",
    "upvotes",
    "downvotes",
    "userVote"
  ],
  properties: {
    id: { type: "string", format: "uuid" },
    upvotes: { type: "integer", minimum: 0 },
    downvotes: { type: "integer", minimum: 0 },
    userVote: { enum: [-1, 1, null] },
    ticketId: { type: "string", format: "uuid" },
    kind: { type: "string", enum: replyKinds },
    body: { type: "string" },
    createdByName: { type: ["string", "null"] },
    createdByProfile: { anyOf: [publicProfileResponseSchema, { type: "null" }] },
    createdAt: { type: "string", format: "date-time" },
    endorsements: { type: "array", items: endorsementResponseSchema }
  }
} as const;

export const replyListLimit = 200;

export interface ReplyList {
  replies: Reply[];
}

export const replyListResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["replies"],
  properties: {
    replies: {
      type: "array",
      maxItems: replyListLimit,
      items: replyResponseSchema
    }
  }
} as const;

export interface ApiError {
  error: {
    code: string;
    message: string;
  };
}

export const ticketAssignmentParamsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ticketId"],
  properties: {
    ticketId: { type: "string", format: "uuid" }
  }
} as const;

export const assignTechnicianBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["assignedTechnicianId"],
  properties: {
    assignedTechnicianId: { type: ["string", "null"], format: "uuid" }
  }
} as const;

export const updateTicketStatusBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["status"],
  properties: {
    status: { type: "string", enum: ticketStatuses }
  }
} as const;

export const updateTicketPriorityBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["priority"],
  properties: {
    priority: { type: "string", enum: ticketPriorities }
  }
} as const;

export interface ReplyEndorsementParams {
  ticketId: string;
  replyId: string;
}

export const replyEndorsementParamsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["ticketId", "replyId"],
  properties: {
    ticketId: { type: "string", format: "uuid" },
    replyId: { type: "string", format: "uuid" }
  }
} as const;

export const endorsementNotesMaxLength = 2_000;

export interface EndorseReplyInput {
  notes?: string;
  markResolved?: boolean;
}

export const endorseReplyBodySchema = {
  type: "object",
  additionalProperties: false,
  properties: {
    notes: { type: "string", maxLength: endorsementNotesMaxLength },
    markResolved: { type: "boolean" }
  }
} as const;

export interface EndorsementUpdate {
  reply: Reply;
  ticket: Ticket;
}

export const endorsementUpdateResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "ticket"],
  properties: {
    reply: replyResponseSchema,
    ticket: ticketResponseSchema
  }
} as const;

export interface PublicSolution {
  ticketId: string;
  title: string;
  answer: string | null;
  sameQuestion: boolean;
}

export const solutionSearchBodySchema = {
  type: "object",
  additionalProperties: false,
  required: ["query"],
  properties: { query: { type: "string", maxLength: 160, pattern: "^[^\\u0000]*$" } }
} as const;

export const solutionSearchResponseSchema = {
  type: "object",
  required: ["solutions"],
  properties: {
    solutions: {
      type: "array",
      items: {
        type: "object",
        required: ["ticketId", "title", "answer", "sameQuestion"],
        properties: {
          ticketId: { type: "string", format: "uuid" },
          title: { type: "string" },
          answer: { type: ["string", "null"] },
          sameQuestion: { type: "boolean" }
        }
      }
    }
  }
} as const;

export const apiErrorResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["error"],
  properties: {
    error: {
      type: "object",
      additionalProperties: false,
      required: ["code", "message"],
      properties: {
        code: { type: "string" },
        message: { type: "string" }
      }
    }
  }
} as const;

export function normalizeCreateTicketInput(input: CreateTicketInput): CreateTicketInput {
  return {
    title: input.title.trim(),
    description: input.description.trim(),
    setup: input.setup.trim(),
    ...(input.additionalInformation === undefined
      ? {}
      : { additionalInformation: input.additionalInformation.trim() }),
    ...(input.postAnonymously === undefined ? {} : { postAnonymously: input.postAnonymously }),
    ...(input.priority === undefined
      ? { priority: "MEDIUM" as const }
      : { priority: input.priority }),
    ...(input.visibility === undefined ? {} : { visibility: input.visibility })
  };
}
