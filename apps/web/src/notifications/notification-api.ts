import { isTicketStatus, type TicketStatus } from "../tickets/ticket-api.js";

interface NotificationBase {
  id: string;
  ticketId: string;
  ticketTitle: string;
  createdAt: string;
  readAt: string | null;
}

/** A ticket the user created changed status. */
export interface StatusChangeNotification extends NotificationBase {
  type: "STATUS_CHANGE";
  previousStatus: TicketStatus;
  newStatus: TicketStatus;
}

/** A technician was assigned to, or removed from, a ticket (ADR-022). */
export interface AssignmentNotification extends NotificationBase {
  type: "ASSIGNED" | "UNASSIGNED";
  previousStatus: null;
  newStatus: null;
}

export type Notification = StatusChangeNotification | AssignmentNotification;

export interface NotificationList {
  notifications: Notification[];
  unreadCount: number;
}

function isNotification(value: unknown): value is Notification {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const notification = value as Record<string, unknown>;

  return (
    typeof notification.id === "string" &&
    typeof notification.ticketId === "string" &&
    typeof notification.ticketTitle === "string" &&
    ((notification.type === "STATUS_CHANGE" &&
      isTicketStatus(notification.previousStatus) &&
      isTicketStatus(notification.newStatus)) ||
      ((notification.type === "ASSIGNED" || notification.type === "UNASSIGNED") &&
        notification.previousStatus === null &&
        notification.newStatus === null)) &&
    typeof notification.createdAt === "string" &&
    (typeof notification.readAt === "string" || notification.readAt === null)
  );
}

export async function getNotifications(): Promise<NotificationList> {
  const response = await fetch("/api/notifications");

  if (!response.ok) {
    throw new Error("Notification listing failed");
  }

  const body: unknown = await response.json();
  if (
    typeof body !== "object" ||
    body === null ||
    !("notifications" in body) ||
    !Array.isArray(body.notifications) ||
    !body.notifications.every(isNotification) ||
    !("unreadCount" in body) ||
    typeof body.unreadCount !== "number"
  ) {
    throw new Error("Notification listing returned an invalid response");
  }

  return { notifications: body.notifications, unreadCount: body.unreadCount };
}

export async function markNotificationsRead(): Promise<void> {
  const response = await fetch("/api/notifications/read", { method: "POST" });

  if (!response.ok) {
    throw new Error("Marking notifications read failed");
  }
}
