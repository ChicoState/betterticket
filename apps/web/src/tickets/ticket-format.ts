import type { Ticket, TicketReplyStatus, TicketStatus } from "./ticket-api.js";

const statusLabels: Record<TicketStatus, string> = {
  OPEN: "Open",
  UNDER_REVIEW: "Under review",
  IN_PROGRESS: "In progress",
  RESOLVED: "Resolved",
  COMPLETED: "Completed"
};

export const ticketProgress: readonly TicketStatus[] = [
  "OPEN",
  "UNDER_REVIEW",
  "IN_PROGRESS",
  "RESOLVED",
  "COMPLETED"
];

export type ProgressStageState = "complete" | "current" | "upcoming";

const createdAtFormat = new Intl.DateTimeFormat(undefined, {
  dateStyle: "medium",
  timeStyle: "short"
});

export function formatStatus(status: TicketStatus): string {
  return statusLabels[status];
}

export function formatReplyStatus(status: TicketReplyStatus): string {
  return status === "OPEN" ? "Open for replies" : "Closed to replies";
}

export function formatVisibility(visibility: Ticket["visibility"]): string {
  return {
    PUBLIC: "Public",
    AUTHENTICATED: "Logged-in users",
    PRIVATE: "Private"
  }[visibility];
}

export function getProgressStageState(
  status: TicketStatus,
  stage: TicketStatus
): ProgressStageState {
  const currentStage = ticketProgress.indexOf(status);
  const stageIndex = ticketProgress.indexOf(stage);

  if (stageIndex < currentStage) {
    return "complete";
  }

  return stageIndex === currentStage ? "current" : "upcoming";
}

export function getNextProgressStatus(status: TicketStatus): TicketStatus | null {
  const nextStage = ticketProgress[ticketProgress.indexOf(status) + 1];
  return nextStage ?? null;
}

/**
 * The stage a technician may move the ticket back to, or null. A completed ticket stays with its
 * owner, so it has none.
 */
export function getPreviousProgressStatus(status: TicketStatus): TicketStatus | null {
  if (status === "COMPLETED") {
    return null;
  }
  return ticketProgress[ticketProgress.indexOf(status) - 1] ?? null;
}

export function formatCreatedAt(createdAt: string): string {
  const date = new Date(createdAt);

  return Number.isNaN(date.getTime()) ? createdAt : createdAtFormat.format(date);
}
