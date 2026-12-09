import type { TicketStatus } from "../tickets/ticket-contract.js";
import type { NotificationType } from "./notification-contract.js";

export interface NotificationRecord {
  id: string;
  ticketId: string;
  ticketTitle: string;
  type: NotificationType;
  /** Set for STATUS_CHANGE; null for assignment notifications. */
  previousStatus: TicketStatus | null;
  newStatus: TicketStatus | null;
  createdAt: Date;
  readAt: Date | null;
}

export interface NotificationRepository {
  listRecent(
    userId: string,
    limit: number
  ): Promise<{ notifications: NotificationRecord[]; unreadCount: number }>;
  markAllRead(userId: string): Promise<void>;
}
