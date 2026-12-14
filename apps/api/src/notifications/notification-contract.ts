import { ticketStatuses, type TicketStatus } from "../tickets/ticket-contract.js";

export const notificationListLimit = 20;

/** Status changes notify ticket owners; assignment changes notify technicians (ADR-022). */
export const notificationTypes = ["STATUS_CHANGE", "ASSIGNED", "UNASSIGNED"] as const;

export type NotificationType = (typeof notificationTypes)[number];

export interface Notification {
  id: string;
  ticketId: string;
  ticketTitle: string;
  type: NotificationType;
  previousStatus: TicketStatus | null;
  newStatus: TicketStatus | null;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationList {
  notifications: Notification[];
  unreadCount: number;
}

export const notificationListResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["notifications", "unreadCount"],
  properties: {
    notifications: {
      type: "array",
      maxItems: notificationListLimit,
      items: {
        type: "object",
        additionalProperties: false,
        required: [
          "id",
          "ticketId",
          "ticketTitle",
          "type",
          "previousStatus",
          "newStatus",
          "createdAt",
          "readAt"
        ],
        properties: {
          id: { type: "string", format: "uuid" },
          ticketId: { type: "string", format: "uuid" },
          ticketTitle: { type: "string" },
          type: { type: "string", enum: notificationTypes },
          previousStatus: { type: ["string", "null"], enum: [...ticketStatuses, null] },
          newStatus: { type: ["string", "null"], enum: [...ticketStatuses, null] },
          createdAt: { type: "string", format: "date-time" },
          readAt: { type: ["string", "null"], format: "date-time" }
        }
      }
    },
    unreadCount: { type: "integer", minimum: 0 }
  }
} as const;
