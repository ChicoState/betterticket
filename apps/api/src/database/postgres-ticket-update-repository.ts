import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  lt,
  max,
  ne,
  or,
  sql,
  type SQL
} from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { activeTicketStatuses } from "../updates/ticket-update-contract.js";
import type {
  TicketUpdateDetailsRecord,
  TicketUpdateRepository,
  TicketUpdateSummaryRecord
} from "../updates/ticket-update-repository.js";
import { InvalidTicketUpdateCursorError } from "../updates/ticket-update-repository.js";
import type { TicketStatus } from "../tickets/ticket-contract.js";
import { notifications, ticketReplies, tickets, ticketUpdateReads, users } from "./schema.js";
import { publicProfileSql } from "../profiles/public-profile-sql.js";

interface UpdateCursor {
  latestActivityAt: Date;
  ticketId: string;
}

export class PostgresTicketUpdateRepository implements TicketUpdateRepository {
  constructor(private readonly database: NodePgDatabase) {}

  async listActive(
    userId: string,
    options: { limit: number; cursor?: string }
  ): Promise<{ updates: TicketUpdateSummaryRecord[]; nextCursor: string | null }> {
    const cursor = options.cursor ? decodeCursor(options.cursor) : null;
    const latestActivity = latestActivityExpression(userId);
    const seenThrough = sql<Date>`coalesce(${ticketUpdateReads.seenThrough}, ${tickets.createdAt})`;
    const cursorFilter = cursor
      ? or(
          lt(latestActivity, cursor.latestActivityAt),
          and(eq(latestActivity, cursor.latestActivityAt), lt(tickets.id, cursor.ticketId))
        )
      : undefined;

    const rows = await this.database
      .select({
        ticketId: tickets.id,
        title: tickets.title,
        status: tickets.status,
        priority: tickets.priority,
        isAnonymous: tickets.isAnonymous,
        creatorName: users.name,
        creatorProfile: publicProfileSql,
        latestActivityAt: latestActivity,
        newSolutionCount:
          sql<number>`(select count(*) from ${ticketReplies} where ${ticketReplies.ticketId} = ${tickets.id} and ${ticketReplies.kind} = 'SOLUTION' and ${nonOwnerReplyActivity(userId)} and date_trunc('milliseconds', ${ticketReplies.createdAt}) > ${seenThrough})`.mapWith(
            Number
          ),
        newCommentCount:
          sql<number>`(select count(*) from ${ticketReplies} where ${ticketReplies.ticketId} = ${tickets.id} and ${ticketReplies.kind} = 'COMMENT' and ${nonOwnerReplyActivity(userId)} and date_trunc('milliseconds', ${ticketReplies.createdAt}) > ${seenThrough})`.mapWith(
            Number
          ),
        hasStatusChange: sql<boolean>`exists(select 1 from ${notifications} where ${notifications.ticketId} = ${tickets.id} and ${notifications.userId} = ${userId} and ${notifications.type} = 'STATUS_CHANGE' and date_trunc('milliseconds', ${notifications.createdAt}) > ${seenThrough})`
      })
      .from(tickets)
      .leftJoin(users, eq(tickets.creatorUserId, users.id))
      .leftJoin(
        ticketUpdateReads,
        and(eq(ticketUpdateReads.ticketId, tickets.id), eq(ticketUpdateReads.userId, userId))
      )
      .where(
        and(
          eq(tickets.creatorUserId, userId),
          inArray(tickets.status, activeTicketStatuses),
          cursorFilter
        )
      )
      .orderBy(desc(latestActivity), desc(tickets.id))
      .limit(options.limit + 1);

    const hasNextPage = rows.length > options.limit;
    const updates = rows
      .slice(0, options.limit)
      .map(({ isAnonymous, creatorName, creatorProfile, ...row }) => ({
        ...row,
        createdByName: isAnonymous ? null : creatorName,
        createdByProfile: isAnonymous ? null : creatorProfile
      }));
    const last = updates.at(-1);
    return {
      updates,
      nextCursor:
        hasNextPage && last
          ? encodeCursor({ latestActivityAt: last.latestActivityAt, ticketId: last.ticketId })
          : null
    };
  }

  async getDetails(userId: string, ticketId: string): Promise<TicketUpdateDetailsRecord | null> {
    const [ticket] = await this.database
      .select({ createdAt: tickets.createdAt, seenThrough: ticketUpdateReads.seenThrough })
      .from(tickets)
      .leftJoin(
        ticketUpdateReads,
        and(eq(ticketUpdateReads.ticketId, tickets.id), eq(ticketUpdateReads.userId, userId))
      )
      .where(
        and(
          eq(tickets.id, ticketId),
          eq(tickets.creatorUserId, userId),
          inArray(tickets.status, activeTicketStatuses)
        )
      )
      .limit(1);
    if (!ticket) return null;

    const cutoff = ticket.seenThrough ?? ticket.createdAt;
    const solutionPage = await this.database
      .select({
        id: ticketReplies.id,
        body: ticketReplies.body,
        createdByName: users.name,
        createdByProfile: publicProfileSql,
        createdAt: ticketReplies.createdAt
      })
      .from(ticketReplies)
      .leftJoin(users, eq(ticketReplies.creatorUserId, users.id))
      .where(
        and(
          eq(ticketReplies.ticketId, ticketId),
          eq(ticketReplies.kind, "SOLUTION"),
          nonOwnerReplyActivity(userId),
          afterCutoff(ticketReplies.createdAt, cutoff)
        )
      )
      .orderBy(asc(ticketReplies.createdAt), asc(ticketReplies.id))
      .limit(201);
    const solutions = solutionPage.slice(0, 200);
    const detailCutoff = solutionPage.length > 200 ? solutions.at(-1)?.createdAt : undefined;

    const [comments, statusChanges] = await Promise.all([
      this.database
        .select({ count: count(), latest: max(ticketReplies.createdAt) })
        .from(ticketReplies)
        .where(
          and(
            eq(ticketReplies.ticketId, ticketId),
            eq(ticketReplies.kind, "COMMENT"),
            nonOwnerReplyActivity(userId),
            afterCutoff(ticketReplies.createdAt, cutoff),
            detailCutoff ? atOrBefore(ticketReplies.createdAt, detailCutoff) : undefined
          )
        ),
      this.database
        .select({
          previousStatus: notifications.previousStatus,
          newStatus: notifications.newStatus,
          createdAt: notifications.createdAt
        })
        .from(notifications)
        .where(
          and(
            eq(notifications.ticketId, ticketId),
            eq(notifications.userId, userId),
            eq(notifications.type, "STATUS_CHANGE"),
            afterCutoff(notifications.createdAt, cutoff),
            detailCutoff ? atOrBefore(notifications.createdAt, detailCutoff) : undefined
          )
        )
        .orderBy(asc(notifications.createdAt), asc(notifications.id))
        .limit(20)
    ]);

    // The query keeps only STATUS_CHANGE rows, whose statuses the schema requires (ADR-022).
    const statusRows = statusChanges.filter(
      (row): row is { previousStatus: TicketStatus; newStatus: TicketStatus; createdAt: Date } =>
        row.previousStatus !== null && row.newStatus !== null
    );
    const firstStatus = statusRows[0];
    const lastStatus = statusRows.at(-1);
    const statusChange =
      firstStatus && lastStatus
        ? {
            previousStatus: firstStatus.previousStatus,
            newStatus: lastStatus.newStatus,
            createdAt: lastStatus.createdAt
          }
        : null;
    const seenThrough = latestDate([
      solutions.at(-1)?.createdAt,
      comments[0]?.latest ?? undefined,
      lastStatus?.createdAt
    ]);

    return {
      ticketId,
      solutions,
      statusChange,
      newCommentCount: comments[0]?.count ?? 0,
      seenThrough
    };
  }

  async markRead(userId: string, ticketId: string, requested: Date): Promise<boolean> {
    return this.database.transaction(async (transaction) => {
      const [ticket] = await transaction
        .select({ createdAt: tickets.createdAt })
        .from(tickets)
        .where(
          and(
            eq(tickets.id, ticketId),
            eq(tickets.creatorUserId, userId),
            inArray(tickets.status, activeTicketStatuses)
          )
        )
        .for("update")
        .limit(1);
      if (!ticket) return false;

      const [replyActivity, statusActivity] = await Promise.all([
        transaction
          .select({ latest: max(ticketReplies.createdAt) })
          .from(ticketReplies)
          .where(and(eq(ticketReplies.ticketId, ticketId), nonOwnerReplyActivity(userId))),
        transaction
          .select({ latest: max(notifications.createdAt) })
          .from(notifications)
          .where(
            and(
              eq(notifications.ticketId, ticketId),
              eq(notifications.userId, userId),
              eq(notifications.type, "STATUS_CHANGE")
            )
          )
      ]);
      const latestActivityAt =
        latestDate([
          ticket.createdAt,
          replyActivity[0]?.latest ?? undefined,
          statusActivity[0]?.latest ?? undefined
        ]) ?? ticket.createdAt;

      const clamped = new Date(
        Math.max(
          ticket.createdAt.getTime(),
          Math.min(requested.getTime(), latestActivityAt.getTime())
        )
      );
      await transaction
        .insert(ticketUpdateReads)
        .values({ userId, ticketId, seenThrough: clamped })
        .onConflictDoUpdate({
          target: [ticketUpdateReads.userId, ticketUpdateReads.ticketId],
          set: {
            seenThrough: sql`greatest(${ticketUpdateReads.seenThrough}, ${clamped})`
          }
        });
      return true;
    });
  }
}

function latestActivityExpression(userId: string) {
  return sql<Date>`date_trunc('milliseconds', greatest(
    ${tickets.createdAt},
    coalesce((select max(${ticketReplies.createdAt}) from ${ticketReplies} where ${ticketReplies.ticketId} = ${tickets.id} and ${nonOwnerReplyActivity(userId)}), ${tickets.createdAt}),
    coalesce((select max(${notifications.createdAt}) from ${notifications} where ${notifications.ticketId} = ${tickets.id} and ${notifications.type} = 'STATUS_CHANGE'), ${tickets.createdAt})
  ))`.mapWith(tickets.createdAt);
}

function nonOwnerReplyActivity(userId: string): SQL {
  return or(isNull(ticketReplies.creatorUserId), ne(ticketReplies.creatorUserId, userId))!;
}

function latestDate(values: Array<Date | undefined>): Date | null {
  const dates = values.filter((value): value is Date => value !== undefined);
  if (dates.length === 0) return null;
  return new Date(Math.max(...dates.map((date) => date.getTime())));
}

function afterCutoff(column: AnyPgColumn, cutoff: Date): SQL {
  // API dates have millisecond precision; compare at the same precision so a returned cutoff
  // clears every activity row represented by that timestamp.
  return sql`date_trunc('milliseconds', ${column}) > ${cutoff}`;
}

function atOrBefore(column: AnyPgColumn, cutoff: Date): SQL {
  return sql`date_trunc('milliseconds', ${column}) <= ${cutoff}`;
}

function encodeCursor(cursor: UpdateCursor): string {
  return Buffer.from(
    JSON.stringify({ at: cursor.latestActivityAt.toISOString(), id: cursor.ticketId })
  ).toString("base64url");
}

function decodeCursor(value: string): UpdateCursor {
  try {
    const decoded: unknown = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (typeof decoded !== "object" || decoded === null) throw new Error();
    const fields = decoded as Record<string, unknown>;
    const latestActivityAt = new Date(String(fields.at));
    if (
      Number.isNaN(latestActivityAt.getTime()) ||
      typeof fields.id !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(fields.id)
    ) {
      throw new Error();
    }
    return { latestActivityAt, ticketId: fields.id };
  } catch {
    throw new InvalidTicketUpdateCursorError("The ticket update cursor is invalid");
  }
}
