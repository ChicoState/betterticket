import { isPublicProfile, type PublicProfile } from "../profiles/profile-api.js";

export interface CreateTicketInput {
  title: string;
  description: string;
  setup: string;
  additionalInformation?: string;
  postAnonymously?: boolean;
  priority?: TicketPriority;
  visibility?: TicketVisibility;
  attachments?: File[];
}

export const ticketPriorities = ["LOW", "MEDIUM", "HIGH"] as const;
export type TicketPriority = (typeof ticketPriorities)[number];
export const ticketSorts = ["votes", "newest", "priority", "popular"] as const;
export type TicketSort = (typeof ticketSorts)[number];

export const ticketVisibilities = ["PUBLIC", "AUTHENTICATED", "PRIVATE"] as const;
export type TicketVisibility = (typeof ticketVisibilities)[number];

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

export class TicketClosedError extends Error {}

export interface CreatedTicket {
  id: string;
}

function isCreatedTicket(value: unknown): value is CreatedTicket {
  return (
    typeof value === "object" && value !== null && "id" in value && typeof value.id === "string"
  );
}

export async function createTicket(input: CreateTicketInput): Promise<CreatedTicket> {
  const { attachments = [], ...ticketFields } = input;
  const request: RequestInit =
    attachments.length === 0
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(ticketFields)
        }
      : {
          method: "POST",
          body: createTicketFormData(ticketFields, attachments)
        };
  const response = await fetch("/api/tickets", {
    ...request
  });

  if (!response.ok) {
    throw new Error("Ticket creation failed");
  }

  const body: unknown = await response.json();
  if (!isCreatedTicket(body)) {
    throw new Error("Ticket creation returned an invalid response");
  }

  return body;
}

function createTicketFormData(
  input: Omit<CreateTicketInput, "attachments">,
  attachments: File[]
): FormData {
  const formData = new FormData();
  for (const [key, value] of Object.entries(input)) {
    if (value !== undefined) {
      formData.append(key, String(value));
    }
  }
  for (const attachment of attachments) {
    formData.append("attachments", attachment);
  }
  return formData;
}

export interface TicketAttachment {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  createdAt: string;
}

function isTicketAttachment(value: unknown): value is TicketAttachment {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const attachment = value as Record<string, unknown>;
  return (
    typeof attachment.id === "string" &&
    typeof attachment.fileName === "string" &&
    typeof attachment.contentType === "string" &&
    typeof attachment.sizeBytes === "number" &&
    typeof attachment.createdAt === "string"
  );
}

export async function listTicketAttachments(ticketId: string): Promise<TicketAttachment[]> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/attachments`);
  if (!response.ok) {
    throw new Error("Ticket attachments could not be loaded");
  }
  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("attachments" in body) ||
    !Array.isArray(body.attachments) ||
    !body.attachments.every(isTicketAttachment)
  ) {
    throw new Error("Ticket attachments returned an invalid response");
  }
  return body.attachments;
}

export function ticketAttachmentPath(
  ticketId: string,
  attachmentId: string,
  preview = false
): string {
  const path = `/api/tickets/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}`;
  return preview ? `${path}?preview=true` : path;
}

export interface Ticket {
  id: string;
  title: string;
  description: string;
  setup: string;
  additionalInformation: string | null;
  status: TicketStatus;
  replyStatus?: TicketReplyStatus;
  canManageReplyStatus?: boolean;
  priority: TicketPriority;
  visibility: TicketVisibility;
  canReply: boolean;
  assignedTechnicianId?: string | null;
  assignedTechnicianName?: string | null;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: string;
  updatedAt: string;
}

export class TicketStatusUpdateError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(message);
    this.name = "TicketStatusUpdateError";
  }
}

export class TicketPriorityUpdateError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(message);
    this.name = "TicketPriorityUpdateError";
  }
}

export function isTicketStatus(value: unknown): value is TicketStatus {
  return typeof value === "string" && ticketStatuses.includes(value as TicketStatus);
}

function isTicketReplyStatus(value: unknown): value is TicketReplyStatus {
  return typeof value === "string" && ticketReplyStatuses.includes(value as TicketReplyStatus);
}

function isTicketPriority(value: unknown): value is TicketPriority {
  return typeof value === "string" && ticketPriorities.includes(value as TicketPriority);
}

function isOptionalNullableString(value: unknown): value is string | null | undefined {
  return value === undefined || value === null || typeof value === "string";
}

function isTicket(value: unknown): value is Ticket {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const ticket = value as Record<string, unknown>;

  return (
    typeof ticket.id === "string" &&
    typeof ticket.title === "string" &&
    typeof ticket.description === "string" &&
    typeof ticket.setup === "string" &&
    (typeof ticket.additionalInformation === "string" || ticket.additionalInformation === null) &&
    isTicketStatus(ticket.status) &&
    (ticket.replyStatus === undefined || isTicketReplyStatus(ticket.replyStatus)) &&
    (ticket.canManageReplyStatus === undefined ||
      typeof ticket.canManageReplyStatus === "boolean") &&
    isTicketPriority(ticket.priority) &&
    ticketVisibilities.includes(ticket.visibility as TicketVisibility) &&
    typeof ticket.canReply === "boolean" &&
    isOptionalNullableString(ticket.assignedTechnicianId) &&
    isOptionalNullableString(ticket.assignedTechnicianName) &&
    (typeof ticket.createdByName === "string" || ticket.createdByName === null) &&
    (ticket.createdByProfile === undefined ||
      ticket.createdByProfile === null ||
      isPublicProfile(ticket.createdByProfile)) &&
    typeof ticket.createdAt === "string" &&
    typeof ticket.updatedAt === "string"
  );
}

export interface ListedTicket extends Ticket {
  votes: VoteState;
}

function isListedTicket(value: unknown): value is ListedTicket {
  return isTicket(value) && "votes" in value && isVoteState(value.votes);
}

export const ticketSearchMaxLength = 200;

export type TicketStatusFilter = "open" | "closed";

export interface TicketSearchOptions {
  status?: TicketStatusFilter;
  /** Search text. Blank text lists tickets without searching. */
  query?: string;
  /** `all` finds tickets containing every word; `any` finds similar tickets, best match first. */
  match?: "all" | "any";
  limit?: number;
}

export function ticketListUrl(sort: TicketSort = "votes", search: TicketSearchOptions = {}) {
  const parameters = new URLSearchParams();
  const query = search.query?.trim();

  if (sort !== "votes") {
    parameters.set("sort", sort);
  }
  if (query) {
    parameters.set("q", query);
    if (search.match === "any") {
      parameters.set("match", "any");
    }
  }
  if (search.status) {
    parameters.set("status", search.status);
  }
  if (search.limit !== undefined) {
    parameters.set("limit", String(search.limit));
  }

  const queryString = parameters.toString();
  return queryString ? `/api/tickets?${queryString}` : "/api/tickets";
}

export async function listTickets(
  sort: TicketSort = "votes",
  search: TicketSearchOptions = {}
): Promise<ListedTicket[]> {
  const response = await fetch(ticketListUrl(sort, search));

  if (!response.ok) {
    throw new Error("Ticket listing failed");
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("tickets" in body) ||
    !Array.isArray(body.tickets) ||
    !body.tickets.every(isListedTicket)
  ) {
    throw new Error("Ticket listing returned an invalid response");
  }

  return body.tickets;
}

export interface PublicSolution {
  ticketId: string;
  title: string;
  answer: string | null;
  sameQuestion: boolean;
}

function isPublicSolution(value: unknown): value is PublicSolution {
  return (
    typeof value === "object" &&
    value !== null &&
    "ticketId" in value &&
    typeof value.ticketId === "string" &&
    "title" in value &&
    typeof value.title === "string" &&
    "answer" in value &&
    (typeof value.answer === "string" || value.answer === null) &&
    "sameQuestion" in value &&
    typeof value.sameQuestion === "boolean"
  );
}

export async function searchPublicSolutions(
  query: string,
  signal: AbortSignal
): Promise<PublicSolution[]> {
  const response = await fetch("/api/tickets/solutions/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query }),
    signal
  });

  if (!response.ok) throw new Error("Solution search failed");

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("solutions" in body) ||
    !Array.isArray(body.solutions) ||
    !body.solutions.every(isPublicSolution)
  ) {
    throw new Error("Solution search returned an invalid response");
  }

  return body.solutions;
}

export async function listTicketHistory(): Promise<Ticket[]> {
  const response = await fetch("/api/tickets/history");

  if (!response.ok) {
    throw new Error("Ticket history failed");
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("tickets" in body) ||
    !Array.isArray(body.tickets) ||
    !body.tickets.every(isTicket)
  ) {
    throw new Error("Ticket history returned an invalid response");
  }

  return body.tickets;
}

export function ticketPath(id: string): string {
  return `/tickets/${encodeURIComponent(id)}`;
}

export async function getTicket(id: string): Promise<Ticket | null> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(id)}`);

  // A malformed ID is rejected with 400; to a visitor that is the same as a missing ticket.
  if (response.status === 404 || response.status === 400) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Ticket lookup failed");
  }

  const body: unknown = await response.json();
  if (!isTicket(body)) {
    throw new Error("Ticket lookup returned an invalid response");
  }

  return body;
}

export interface AiAnalysis {
  summary: string;
  category: string;
  possibleCauses: string[];
  troubleshootingSteps: string[];
  possibleSolutions: string[];
  technicianAssistanceReason: string;
  generatedAt: string;
}

export interface AiAnalysisResponse {
  status: "AVAILABLE" | "UNAVAILABLE";
  analysis: AiAnalysis | null;
  feedback: {
    helpfulCount: number;
    notHelpfulCount: number;
    userFeedback: boolean | null;
  };
}

function isAiAnalysis(value: unknown): value is AiAnalysis {
  if (typeof value !== "object" || value === null) return false;
  const analysis = value as Record<string, unknown>;
  const isStringArray = (items: unknown): items is string[] =>
    Array.isArray(items) && items.every((item) => typeof item === "string");
  return (
    typeof analysis.summary === "string" &&
    typeof analysis.category === "string" &&
    isStringArray(analysis.possibleCauses) &&
    isStringArray(analysis.troubleshootingSteps) &&
    isStringArray(analysis.possibleSolutions) &&
    typeof analysis.technicianAssistanceReason === "string" &&
    typeof analysis.generatedAt === "string"
  );
}

function isAiAnalysisResponse(value: unknown): value is AiAnalysisResponse {
  if (typeof value !== "object" || value === null) return false;
  const body = value as Record<string, unknown>;
  const feedback = body.feedback;
  const feedbackRecord =
    typeof feedback === "object" && feedback !== null
      ? (feedback as Record<string, unknown>)
      : null;
  return (
    (body.status === "AVAILABLE" || body.status === "UNAVAILABLE") &&
    (body.analysis === null || isAiAnalysis(body.analysis)) &&
    feedbackRecord !== null &&
    typeof feedbackRecord.helpfulCount === "number" &&
    typeof feedbackRecord.notHelpfulCount === "number" &&
    (feedbackRecord.userFeedback === null || typeof feedbackRecord.userFeedback === "boolean")
  );
}

export async function getAiAnalysis(ticketId: string): Promise<AiAnalysisResponse> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/ai-analysis`);
  if (!response.ok) throw new Error("AI analysis lookup failed");
  const body: unknown = await response.json();
  if (!isAiAnalysisResponse(body)) throw new Error("AI analysis returned an invalid response");
  return body;
}

export async function submitAiFeedback(
  ticketId: string,
  helped: boolean
): Promise<AiAnalysisResponse> {
  const response = await fetch(
    `/api/tickets/${encodeURIComponent(ticketId)}/ai-analysis/feedback`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ helped })
    }
  );
  if (!response.ok) throw new Error("AI feedback submission failed");
  const body: unknown = await response.json();
  if (!isAiAnalysisResponse(body)) throw new Error("AI feedback returned an invalid response");
  return body;
}

function isApiError(value: unknown): value is { error: { code?: unknown; message?: unknown } } {
  if (typeof value !== "object" || value === null || !("error" in value)) {
    return false;
  }

  const error = value.error;
  return typeof error === "object" && error !== null;
}

async function readApiError(
  response: Response,
  fallbackMessage: string
): Promise<{ code: string | undefined; message: string }> {
  try {
    const body: unknown = await response.json();
    if (isApiError(body)) {
      const error = body.error as { code?: unknown; message?: unknown };
      return {
        code: typeof error.code === "string" ? error.code : undefined,
        message: typeof error.message === "string" ? error.message : fallbackMessage
      };
    }
  } catch {
    // Use the stable client message when the server does not return JSON.
  }

  return { code: undefined, message: fallbackMessage };
}

export async function updateTicketStatus(ticketId: string, status: TicketStatus): Promise<Ticket> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ status })
  });

  if (!response.ok) {
    const { code, message } = await readApiError(response, "Ticket status update failed");
    throw new TicketStatusUpdateError(message, response.status, code);
  }

  const body: unknown = await response.json();
  if (!isTicket(body)) {
    throw new Error("Ticket status update returned an invalid response");
  }

  return body;
}

export async function updateTicketPriority(
  ticketId: string,
  priority: TicketPriority
): Promise<Ticket> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/priority`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ priority })
  });

  if (!response.ok) {
    const { code, message } = await readApiError(response, "Ticket priority update failed");
    throw new TicketPriorityUpdateError(message, response.status, code);
  }

  const body: unknown = await response.json();
  if (!isTicket(body)) {
    throw new Error("Ticket priority update returned an invalid response");
  }

  return body;
}

/** An IT team member a ticket can be assigned to. */
export interface Technician {
  id: string;
  name: string;
}

function isTechnician(value: unknown): value is Technician {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const technician = value as Record<string, unknown>;
  return typeof technician.id === "string" && typeof technician.name === "string";
}

export async function listTechnicians(): Promise<Technician[]> {
  const response = await fetch("/api/technicians");
  if (!response.ok) {
    throw new Error("Technician lookup failed");
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("technicians" in body) ||
    !Array.isArray(body.technicians) ||
    !body.technicians.every(isTechnician)
  ) {
    throw new Error("Technician lookup returned an invalid response");
  }

  return body.technicians;
}

export class TicketAssignmentError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(message);
    this.name = "TicketAssignmentError";
  }
}

/** Assigns the ticket to a technician, or unassigns it with `null`. */
export async function assignTicket(
  ticketId: string,
  assignedTechnicianId: string | null
): Promise<Ticket> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/assignment`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ assignedTechnicianId })
  });

  if (!response.ok) {
    const { code, message } = await readApiError(response, "Ticket assignment failed");
    throw new TicketAssignmentError(message, response.status, code);
  }

  const body: unknown = await response.json();
  if (!isTicket(body)) {
    throw new Error("Ticket assignment returned an invalid response");
  }

  return body;
}

export const replyKinds = ["SOLUTION", "COMMENT"] as const;
export type ReplyKind = (typeof replyKinds)[number];

export interface Endorsement {
  id: string;
  technicianName: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
  isOwn: boolean;
}

export interface Reply extends VoteState {
  id: string;
  kind: ReplyKind;
  body: string;
  createdByName: string | null;
  createdByProfile?: PublicProfile | null;
  createdAt: string;
  endorsements: Endorsement[];
}

function isEndorsement(value: unknown): value is Endorsement {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const endorsement = value as Record<string, unknown>;

  return (
    typeof endorsement.id === "string" &&
    typeof endorsement.technicianName === "string" &&
    (typeof endorsement.notes === "string" || endorsement.notes === null) &&
    typeof endorsement.createdAt === "string" &&
    typeof endorsement.updatedAt === "string" &&
    typeof endorsement.isOwn === "boolean"
  );
}

function isReply(value: unknown): value is Reply {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const reply = value as Record<string, unknown>;

  return (
    isVoteState(reply) &&
    typeof reply.id === "string" &&
    replyKinds.includes(reply.kind as ReplyKind) &&
    typeof reply.body === "string" &&
    (typeof reply.createdByName === "string" || reply.createdByName === null) &&
    (reply.createdByProfile === undefined ||
      reply.createdByProfile === null ||
      isPublicProfile(reply.createdByProfile)) &&
    typeof reply.createdAt === "string" &&
    Array.isArray(reply.endorsements) &&
    reply.endorsements.every(isEndorsement)
  );
}

function repliesUrl(ticketId: string): string {
  return `/api/tickets/${encodeURIComponent(ticketId)}/replies`;
}

export async function listReplies(ticketId: string): Promise<Reply[]> {
  const response = await fetch(repliesUrl(ticketId));

  if (!response.ok) {
    throw new Error("Reply listing failed");
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("replies" in body) ||
    !Array.isArray(body.replies) ||
    !body.replies.every(isReply)
  ) {
    throw new Error("Reply listing returned an invalid response");
  }

  return body.replies;
}

export async function createReply(ticketId: string, body: string, kind: ReplyKind): Promise<Reply> {
  const response = await fetch(repliesUrl(ticketId), {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body, kind })
  });

  if (response.status === 409) {
    throw new TicketClosedError("This ticket is closed to new replies");
  }
  if (!response.ok) {
    throw new Error("Reply creation failed");
  }

  const reply: unknown = await response.json();
  if (!isReply(reply)) {
    throw new Error("Reply creation returned an invalid response");
  }

  return reply;
}

export async function completeTicket(ticketId: string): Promise<Ticket> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/complete`, {
    method: "POST"
  });

  if (!response.ok) {
    throw new Error("Ticket completion failed");
  }

  const ticket: unknown = await response.json();
  if (!isTicket(ticket)) {
    throw new Error("Ticket completion returned an invalid response");
  }

  return ticket;
}

export type VoteValue = -1 | 1;
export interface VoteState {
  upvotes: number;
  downvotes: number;
  userVote: VoteValue | null;
}
function isVoteState(value: unknown): value is VoteState {
  if (typeof value !== "object" || value === null) return false;
  const state = value as Record<string, unknown>;
  return (
    typeof state.upvotes === "number" &&
    Number.isSafeInteger(state.upvotes) &&
    state.upvotes >= 0 &&
    typeof state.downvotes === "number" &&
    Number.isSafeInteger(state.downvotes) &&
    state.downvotes >= 0 &&
    (state.userVote === null || state.userVote === 1 || state.userVote === -1)
  );
}
export class VoteError extends Error {
  constructor(readonly status: number) {
    super("Unable to save vote");
    this.name = "VoteError";
  }
}
export async function setReplyVote(
  ticketId: string,
  replyId: string,
  value: VoteValue | null
): Promise<VoteState> {
  return saveVote(`${repliesUrl(ticketId)}/${encodeURIComponent(replyId)}/vote`, value);
}
export async function getTicketVote(ticketId: string): Promise<VoteState> {
  return readVoteResponse(await fetch(ticketVoteUrl(ticketId)));
}
export async function setTicketVote(ticketId: string, value: VoteValue | null): Promise<VoteState> {
  return saveVote(ticketVoteUrl(ticketId), value);
}
function ticketVoteUrl(ticketId: string): string {
  return `/api/tickets/${encodeURIComponent(ticketId)}/vote`;
}
async function saveVote(url: string, value: VoteValue | null): Promise<VoteState> {
  return readVoteResponse(
    await fetch(
      url,
      value === null
        ? { method: "DELETE" }
        : {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ value })
          }
    )
  );
}
async function readVoteResponse(response: Response): Promise<VoteState> {
  if (!response.ok) throw new VoteError(response.status);
  const state: unknown = await response.json();
  if (!isVoteState(state)) throw new Error("Voting returned an invalid response");
  return state;
}

export async function updateTicketReplyStatus(
  ticketId: string,
  replyStatus: TicketReplyStatus
): Promise<Ticket> {
  const response = await fetch(`/api/tickets/${encodeURIComponent(ticketId)}/reply-status`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ replyStatus })
  });

  if (!response.ok) {
    throw new Error("Ticket reply status update failed");
  }

  const ticket: unknown = await response.json();
  if (!isTicket(ticket)) {
    throw new Error("Ticket reply status update returned an invalid response");
  }

  return ticket;
}

export class EndorsementError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | undefined
  ) {
    super(message);
    this.name = "EndorsementError";
  }
}

export interface EndorseReplyInput {
  notes: string;
  markResolved: boolean;
}

function endorsementUrl(ticketId: string, replyId: string): string {
  return `${repliesUrl(ticketId)}/${encodeURIComponent(replyId)}/endorsement`;
}

export async function endorseReply(
  ticketId: string,
  replyId: string,
  input: EndorseReplyInput
): Promise<{ reply: Reply; ticket: Ticket }> {
  const response = await fetch(endorsementUrl(ticketId, replyId), {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input)
  });

  if (!response.ok) {
    const { code, message } = await readApiError(response, "Endorsement failed");
    throw new EndorsementError(message, response.status, code);
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("reply" in body) ||
    !("ticket" in body) ||
    !isReply(body.reply) ||
    !isTicket(body.ticket)
  ) {
    throw new Error("Endorsement returned an invalid response");
  }

  return { reply: body.reply, ticket: body.ticket };
}

export async function withdrawEndorsement(ticketId: string, replyId: string): Promise<void> {
  const response = await fetch(endorsementUrl(ticketId, replyId), { method: "DELETE" });

  if (!response.ok) {
    const { code, message } = await readApiError(response, "Endorsement withdrawal failed");
    throw new EndorsementError(message, response.status, code);
  }
}
