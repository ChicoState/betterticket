import {
  isTicketStatus,
  ticketPriorities,
  type TicketPriority,
  type TicketStatus
} from "../tickets/ticket-api.js";
import { isPublicProfile, type PublicProfile } from "../profiles/profile-api.js";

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

function isSummary(value: unknown): value is TicketUpdateSummary {
  if (typeof value !== "object" || value === null) return false;
  const summary = value as Record<string, unknown>;
  return (
    typeof summary.ticketId === "string" &&
    typeof summary.title === "string" &&
    isTicketStatus(summary.status) &&
    ticketPriorities.includes(summary.priority as TicketPriority) &&
    typeof summary.latestActivityAt === "string" &&
    Number.isInteger(summary.newSolutionCount) &&
    Number(summary.newSolutionCount) >= 0 &&
    Number.isInteger(summary.newCommentCount) &&
    Number(summary.newCommentCount) >= 0 &&
    typeof summary.hasStatusChange === "boolean" &&
    (summary.createdByName === undefined ||
      typeof summary.createdByName === "string" ||
      summary.createdByName === null) &&
    (summary.createdByProfile === undefined ||
      summary.createdByProfile === null ||
      isPublicProfile(summary.createdByProfile))
  );
}

export async function listTicketUpdates(cursor?: string): Promise<TicketUpdateList> {
  const parameters = new URLSearchParams({ limit: "20" });
  if (cursor) parameters.set("cursor", cursor);
  const response = await fetch(`/api/ticket-updates?${parameters}`);
  if (!response.ok) throw new Error("Ticket update listing failed");

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("tickets" in body) ||
    !Array.isArray(body.tickets) ||
    !body.tickets.every(isSummary) ||
    !("nextCursor" in body) ||
    (typeof body.nextCursor !== "string" && body.nextCursor !== null)
  ) {
    throw new Error("Ticket update listing returned an invalid response");
  }
  return { tickets: body.tickets, nextCursor: body.nextCursor };
}

function isSolution(value: unknown): value is TicketUpdateDetails["solutions"][number] {
  if (typeof value !== "object" || value === null) return false;
  const solution = value as Record<string, unknown>;
  return (
    typeof solution.id === "string" &&
    typeof solution.body === "string" &&
    (typeof solution.createdByName === "string" || solution.createdByName === null) &&
    (solution.createdByProfile === undefined ||
      solution.createdByProfile === null ||
      isPublicProfile(solution.createdByProfile)) &&
    typeof solution.createdAt === "string"
  );
}

function isStatusChange(value: unknown): value is NonNullable<TicketUpdateDetails["statusChange"]> {
  if (typeof value !== "object" || value === null) return false;
  const change = value as Record<string, unknown>;
  return (
    isTicketStatus(change.previousStatus) &&
    isTicketStatus(change.newStatus) &&
    typeof change.createdAt === "string"
  );
}

function isDetails(value: unknown): value is TicketUpdateDetails {
  if (typeof value !== "object" || value === null) return false;
  const details = value as Record<string, unknown>;
  return (
    typeof details.ticketId === "string" &&
    Array.isArray(details.solutions) &&
    details.solutions.every(isSolution) &&
    (details.statusChange === null || isStatusChange(details.statusChange)) &&
    Number.isInteger(details.newCommentCount) &&
    Number(details.newCommentCount) >= 0 &&
    (typeof details.seenThrough === "string" || details.seenThrough === null)
  );
}

export async function getTicketUpdateDetails(ticketId: string): Promise<TicketUpdateDetails> {
  const response = await fetch(`/api/ticket-updates/${encodeURIComponent(ticketId)}`);
  if (!response.ok) throw new Error("Ticket update details failed");

  const body: unknown = await response.json();
  if (!isDetails(body)) throw new Error("Ticket update details returned an invalid response");
  return body;
}

export async function markTicketUpdateRead(ticketId: string, seenThrough: string): Promise<void> {
  const response = await fetch(`/api/ticket-updates/${encodeURIComponent(ticketId)}/read`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ seenThrough })
  });
  if (!response.ok) throw new Error("Marking ticket update read failed");
}
