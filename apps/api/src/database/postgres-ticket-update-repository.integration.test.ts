import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createDatabase } from "./client.js";
import { PostgresTicketRepository } from "./postgres-ticket-repository.js";
import { PostgresTicketUpdateRepository } from "./postgres-ticket-update-repository.js";
import { notifications, ticketReplies, tickets, ticketUpdateReads, users } from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for PostgreSQL integration tests");

const { database, close } = createDatabase(databaseUrl);
const ticketRepository = new PostgresTicketRepository(database);
const updateRepository = new PostgresTicketUpdateRepository(database);

async function insertUser(username: string, role: "USER" | "TECHNICIAN" = "USER") {
  const [user] = await database
    .insert(users)
    .values({ name: username, username, passwordHash: "not-used", role })
    .returning();
  if (!user) throw new Error("User insert did not return a row");
  return user;
}

describe("PostgresTicketUpdateRepository", () => {
  beforeEach(async () => {
    await database.delete(ticketUpdateReads);
    await database.delete(notifications);
    await database.delete(ticketReplies);
    await database.delete(tickets);
    await database.delete(users);
  });

  afterAll(close);

  it("lists non-completed owned tickets and derives historical unseen counts", async () => {
    const owner = await insertUser("owner");
    const other = await insertUser("other");
    const technician = await insertUser("tech", "TECHNICIAN");
    const owned = await ticketRepository.create(
      {
        title: "Owned printer",
        description: "Printer is offline.",
        setup: "Library",
        priority: "HIGH",
        postAnonymously: true
      },
      owner
    );
    const resolved = await ticketRepository.create(
      { title: "Resolved", description: "Already fixed.", setup: "Desk" },
      owner
    );
    const completed = await ticketRepository.create(
      { title: "Completed", description: "Owner confirmed the fix.", setup: "Desk" },
      owner
    );
    const someoneElses = await ticketRepository.create(
      { title: "Other", description: "Not mine.", setup: "Office" },
      other
    );
    await database.insert(ticketReplies).values([
      { ticketId: owned.id, kind: "SOLUTION", body: "Restart the spooler." },
      { ticketId: owned.id, kind: "COMMENT", body: "This affects floor two." },
      { ticketId: someoneElses.id, kind: "COMMENT", body: "Private count." }
    ]);
    await ticketRepository.updateStatus(owned.id, "UNDER_REVIEW", technician.id);
    await database.update(tickets).set({ status: "RESOLVED" }).where(eq(tickets.id, resolved.id));
    await database.update(tickets).set({ status: "COMPLETED" }).where(eq(tickets.id, completed.id));

    const result = await updateRepository.listActive(owner.id, { limit: 20 });

    expect(result.nextCursor).toBeNull();
    expect(result.updates).toHaveLength(2);
    expect(
      result.updates.find((update) => update.ticketId === owned.id)?.createdByProfile
    ).toBeNull();
    expect(
      result.updates.find((update) => update.ticketId === resolved.id)?.createdByProfile
    ).toEqual({
      name: "owner",
      aboutMe: null,
      contactEmail: null,
      contactPhone: null,
      avatarUrl: null
    });
    expect(result.updates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          ticketId: owned.id,
          title: "Owned printer",
          status: "UNDER_REVIEW",
          priority: "HIGH",
          newSolutionCount: 1,
          newCommentCount: 1,
          hasStatusChange: true
        }),
        expect.objectContaining({
          ticketId: resolved.id,
          title: "Resolved",
          status: "RESOLVED"
        })
      ])
    );
  });

  it("excludes the owner's replies while retaining technician activity", async () => {
    const owner = await insertUser("owner");
    const technician = await insertUser("tech", "TECHNICIAN");
    const ticket = await ticketRepository.create(
      { title: "Printer", description: "Offline.", setup: "Library" },
      owner
    );
    const ownerActivityAt = new Date(ticket.createdAt.getTime() + 1_000);
    const technicianActivityAt = new Date(ticket.createdAt.getTime() + 2_000);

    await database.insert(ticketReplies).values([
      {
        ticketId: ticket.id,
        kind: "SOLUTION",
        body: "Owner solution.",
        creatorUserId: owner.id,
        createdAt: ownerActivityAt
      },
      {
        ticketId: ticket.id,
        kind: "COMMENT",
        body: "Owner comment.",
        creatorUserId: owner.id,
        createdAt: ownerActivityAt
      },
      {
        ticketId: ticket.id,
        kind: "SOLUTION",
        body: "Technician solution.",
        creatorUserId: technician.id,
        createdAt: technicianActivityAt
      },
      {
        ticketId: ticket.id,
        kind: "COMMENT",
        body: "Technician comment.",
        creatorUserId: technician.id,
        createdAt: technicianActivityAt
      }
    ]);

    const listed = await updateRepository.listActive(owner.id, { limit: 20 });
    expect(listed.updates[0]).toMatchObject({
      newSolutionCount: 1,
      newCommentCount: 1,
      latestActivityAt: technicianActivityAt
    });

    const details = await updateRepository.getDetails(owner.id, ticket.id);
    expect(details).toMatchObject({
      solutions: [{ body: "Technician solution.", createdByName: "tech" }],
      newCommentCount: 1,
      seenThrough: technicianActivityAt
    });
  });

  it("does not treat owner-only replies as ticket updates", async () => {
    const owner = await insertUser("owner");
    const ticket = await ticketRepository.create(
      { title: "Laptop", description: "Won't boot.", setup: "Desk" },
      owner
    );
    await database.insert(ticketReplies).values([
      {
        ticketId: ticket.id,
        kind: "SOLUTION",
        body: "Owner solution.",
        creatorUserId: owner.id,
        createdAt: new Date(ticket.createdAt.getTime() + 1_000)
      },
      {
        ticketId: ticket.id,
        kind: "COMMENT",
        body: "Owner comment.",
        creatorUserId: owner.id,
        createdAt: new Date(ticket.createdAt.getTime() + 2_000)
      }
    ]);

    const listed = await updateRepository.listActive(owner.id, { limit: 20 });
    expect(listed.updates[0]).toMatchObject({
      newSolutionCount: 0,
      newCommentCount: 0,
      hasStatusChange: false,
      latestActivityAt: ticket.createdAt
    });
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toMatchObject({
      solutions: [],
      statusChange: null,
      newCommentCount: 0,
      seenThrough: null
    });
  });

  it("reflects priority edits in history and updates without altering reply ownership or activity", async () => {
    const owner = await insertUser("priority-owner");
    const technician = await insertUser("priority-tech", "TECHNICIAN");
    const ticket = await ticketRepository.create(
      {
        title: "Priority integration",
        description: "Offline",
        setup: "Desk",
        visibility: "PRIVATE"
      },
      owner
    );
    await database
      .update(tickets)
      .set({ createdAt: new Date("2026-01-01T00:00:00Z") })
      .where(eq(tickets.id, ticket.id));
    await ticketRepository.createReply(ticket.id, "Check the cable", "SOLUTION", technician);
    const details = await updateRepository.getDetails(owner.id, ticket.id);
    expect(details?.solutions).toEqual([
      expect.objectContaining({ body: "Check the cable", createdByName: technician.name })
    ]);

    await ticketRepository.updatePriority(ticket.id, "HIGH");

    expect(await ticketRepository.listByCreator(owner.id, 100)).toEqual([
      expect.objectContaining({ id: ticket.id, priority: "HIGH", creatorUserId: owner.id })
    ]);
    expect((await updateRepository.listActive(owner.id, { limit: 20 })).updates).toEqual([
      expect.objectContaining({ ticketId: ticket.id, priority: "HIGH", hasStatusChange: false })
    ]);
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toEqual(details);
    expect(await ticketRepository.listByCreator(technician.id, 100)).toEqual([]);
    expect(await updateRepository.getDetails(technician.id, ticket.id)).toBeNull();
  });

  it("groups unseen details and keeps notification read state independent", async () => {
    const owner = await insertUser("owner");
    const technician = await insertUser("tech", "TECHNICIAN");
    const ticket = await ticketRepository.create(
      { title: "Printer", description: "Offline.", setup: "Library" },
      owner
    );
    const [solution] = await database
      .insert(ticketReplies)
      .values({
        ticketId: ticket.id,
        kind: "SOLUTION",
        body: "Restart the spooler.",
        creatorUserId: technician.id
      })
      .returning();
    await database
      .insert(ticketReplies)
      .values({ ticketId: ticket.id, kind: "COMMENT", body: "Still broken." });
    await ticketRepository.updateStatus(ticket.id, "UNDER_REVIEW", technician.id);
    await ticketRepository.updateStatus(ticket.id, "IN_PROGRESS", technician.id);

    const details = await updateRepository.getDetails(owner.id, ticket.id);

    expect(details).toMatchObject({
      ticketId: ticket.id,
      solutions: [{ id: solution?.id, body: "Restart the spooler.", createdByName: "tech" }],
      statusChange: { previousStatus: "OPEN", newStatus: "IN_PROGRESS" },
      newCommentCount: 1
    });
    expect(details?.seenThrough).toBeInstanceOf(Date);

    expect(await updateRepository.markRead(owner.id, ticket.id, details!.seenThrough!)).toBe(true);
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toMatchObject({
      solutions: [],
      statusChange: null,
      newCommentCount: 0,
      seenThrough: null
    });
    expect(
      await database
        .select({ readAt: notifications.readAt })
        .from(notifications)
        .where(eq(notifications.ticketId, ticket.id))
    ).toEqual([{ readAt: null }, { readAt: null }]);
  });

  it("ignores assignment notifications for a technician who owns the ticket", async () => {
    const owner = await insertUser("owner-tech", "TECHNICIAN");
    const assigner = await insertUser("assigner", "TECHNICIAN");
    const ticket = await ticketRepository.create(
      { title: "Docking station", description: "No display.", setup: "Office" },
      owner
    );

    await ticketRepository.assignTechnician(ticket.id, owner.id, assigner.id);

    const [update] = (await updateRepository.listActive(owner.id, { limit: 20 })).updates;
    expect(update).toMatchObject({ ticketId: ticket.id, hasStatusChange: false });
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toMatchObject({
      statusChange: null
    });
  });

  it("never rewinds a read marker and clamps it to known activity", async () => {
    const owner = await insertUser("owner");
    const ticket = await ticketRepository.create(
      { title: "Laptop", description: "Won't boot.", setup: "Desk" },
      owner
    );
    const [comment] = await database
      .insert(ticketReplies)
      .values({ ticketId: ticket.id, kind: "COMMENT", body: "Try safe mode." })
      .returning();

    await updateRepository.markRead(owner.id, ticket.id, new Date("2999-01-01T00:00:00.000Z"));
    await updateRepository.markRead(owner.id, ticket.id, new Date("2000-01-01T00:00:00.000Z"));

    const [read] = await database
      .select()
      .from(ticketUpdateReads)
      .where(
        and(eq(ticketUpdateReads.userId, owner.id), eq(ticketUpdateReads.ticketId, ticket.id))
      );
    expect(read?.seenThrough).toEqual(comment?.createdAt);
  });

  it("returns stable pages ordered by latest activity", async () => {
    const owner = await insertUser("owner");
    const first = await ticketRepository.create(
      { title: "First", description: "First issue.", setup: "Desk" },
      owner
    );
    const second = await ticketRepository.create(
      { title: "Second", description: "Second issue.", setup: "Desk" },
      owner
    );
    await database
      .update(tickets)
      .set({ createdAt: new Date("2026-12-01T10:00:00.000Z") })
      .where(eq(tickets.id, first.id));
    await database
      .update(tickets)
      .set({ createdAt: new Date("2026-12-01T11:00:00.000Z") })
      .where(eq(tickets.id, second.id));

    const firstPage = await updateRepository.listActive(owner.id, { limit: 1 });
    const secondPage = await updateRepository.listActive(owner.id, {
      limit: 1,
      cursor: firstPage.nextCursor!
    });

    expect(firstPage.updates.map((update) => update.ticketId)).toEqual([second.id]);
    expect(secondPage.updates.map((update) => update.ticketId)).toEqual([first.id]);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("does not skip tickets whose activity differs only below cursor precision", async () => {
    const owner = await insertUser("owner");
    const first = await ticketRepository.create(
      { title: "First", description: "First issue.", setup: "Desk" },
      owner
    );
    const second = await ticketRepository.create(
      { title: "Second", description: "Second issue.", setup: "Desk" },
      owner
    );
    await database.execute(
      sql`update tickets set created_at = '2026-12-01 10:00:00.000900+00' where id = ${first.id}`
    );
    await database.execute(
      sql`update tickets set created_at = '2026-12-01 10:00:00.000800+00' where id = ${second.id}`
    );

    const firstPage = await updateRepository.listActive(owner.id, { limit: 1 });
    const secondPage = await updateRepository.listActive(owner.id, {
      limit: 1,
      cursor: firstPage.nextCursor!
    });

    expect(firstPage.updates).toHaveLength(1);
    expect(secondPage.updates).toHaveLength(1);
    expect(
      new Set([...firstPage.updates, ...secondPage.updates].map((update) => update.ticketId))
    ).toEqual(new Set([first.id, second.id]));
  });

  it("does not mark activity beyond the bounded solution detail page", async () => {
    const owner = await insertUser("owner");
    const ticket = await ticketRepository.create(
      { title: "Busy ticket", description: "Many suggestions.", setup: "Lab" },
      owner
    );
    const start = new Date(ticket.createdAt.getTime() + 1_000);
    await database.insert(ticketReplies).values(
      Array.from({ length: 201 }, (_, index) => ({
        ticketId: ticket.id,
        kind: "SOLUTION" as const,
        body: `Solution ${index + 1}`,
        createdAt: new Date(start.getTime() + index * 1_000)
      }))
    );
    await database.insert(ticketReplies).values({
      ticketId: ticket.id,
      kind: "COMMENT",
      body: "Later comment",
      createdAt: new Date(start.getTime() + 202_000)
    });

    const details = await updateRepository.getDetails(owner.id, ticket.id);
    expect(details?.solutions).toHaveLength(200);
    expect(details?.newCommentCount).toBe(0);
    await updateRepository.markRead(owner.id, ticket.id, details!.seenThrough!);

    expect((await updateRepository.listActive(owner.id, { limit: 20 })).updates[0]).toMatchObject({
      newSolutionCount: 1,
      newCommentCount: 1
    });
  });

  it("allows resolved details, rejects completed and non-owned details, and removes reads by cascade", async () => {
    const owner = await insertUser("owner");
    const other = await insertUser("other");
    const ticket = await ticketRepository.create(
      { title: "Laptop", description: "Won't boot.", setup: "Desk" },
      owner
    );
    await updateRepository.markRead(owner.id, ticket.id, ticket.createdAt);

    expect(await updateRepository.getDetails(other.id, ticket.id)).toBeNull();
    await database.update(tickets).set({ status: "RESOLVED" }).where(eq(tickets.id, ticket.id));
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toMatchObject({
      ticketId: ticket.id
    });
    expect(await updateRepository.markRead(owner.id, ticket.id, ticket.createdAt)).toBe(true);

    await database.update(tickets).set({ status: "COMPLETED" }).where(eq(tickets.id, ticket.id));
    expect(await updateRepository.getDetails(owner.id, ticket.id)).toBeNull();
    expect(await updateRepository.markRead(owner.id, ticket.id, ticket.createdAt)).toBe(false);

    await database.delete(tickets).where(eq(tickets.id, ticket.id));
    expect(await database.select().from(ticketUpdateReads)).toEqual([]);
  });
});
