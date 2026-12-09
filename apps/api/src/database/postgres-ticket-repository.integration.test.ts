import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { asc, eq } from "drizzle-orm";

import { createDatabase } from "./client.js";
import { PostgresTicketRepository } from "./postgres-ticket-repository.js";
import { PostgresProfileRepository } from "./postgres-profile-repository.js";
import {
  ticketStatuses,
  type TicketPriority,
  type TicketSearch
} from "../tickets/ticket-contract.js";
import {
  notifications,
  replyEndorsements,
  sessions,
  ticketAttachments,
  ticketReplies,
  ticketReplyVotes,
  ticketVotes,
  tickets,
  users
} from "./schema.js";

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is required for PostgreSQL integration tests");
}

const { database, close } = createDatabase(databaseUrl);
const actorId = "8d98734d-647b-4ae5-a9a3-59eb30c160a6";

describe("PostgresTicketRepository", () => {
  beforeEach(async () => {
    await database.delete(ticketAttachments);
    await database.delete(ticketReplies);
    await database.delete(tickets);
    await database.delete(sessions);
    await database.delete(users);
  });

  afterAll(close);

  it("persists and returns a ticket with database-generated fields", async () => {
    const repository = new PostgresTicketRepository(database);

    const created = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });

    const storedTickets = await database.select().from(tickets);

    expect(storedTickets).toHaveLength(1);
    expect(created).toMatchObject({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42",
      additionalInformation: null,
      status: "OPEN",
      priority: "MEDIUM",
      visibility: "PUBLIC",
      assignedTechnicianId: null
    });
    expect(created.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    expect(created.createdAt).toBeInstanceOf(Date);
    expect(created.updatedAt).toBeInstanceOf(Date);
    expect(created.replyStatus).toBe("OPEN");
  });

  it("finds public answers and distinguishes duplicate questions from related tickets", async () => {
    const repository = new PostgresTicketRepository(database);
    await database.insert(users).values({
      id: actorId,
      name: "IT Technician",
      username: "solution.tech",
      passwordHash: "unused",
      role: "TECHNICIAN"
    });

    async function createQuestion(
      title: string,
      visibility: "PUBLIC" | "AUTHENTICATED" | "PRIVATE",
      endorsed: boolean
    ) {
      const ticket = await repository.create({
        title,
        visibility,
        description: "Connection drops",
        setup: "Laptop"
      });
      const result = await repository.createReply(
        ticket.id,
        "Reconnect to the network.",
        "SOLUTION"
      );
      if (result.type !== "created") throw new Error("Expected a solution reply");
      if (endorsed) {
        await repository.endorseReply(ticket.id, result.reply.id, actorId, {
          notes: null,
          markResolved: false
        });
      }
      return { ticket, reply: result.reply };
    }

    const publicQuestion = await createQuestion("Wi-Fi keeps dropping", "PUBLIC", true);
    const second = await repository.createReply(
      publicQuestion.ticket.id,
      "Try another access point.",
      "SOLUTION"
    );
    if (second.type !== "created") throw new Error("Expected a solution reply");
    await database
      .update(ticketReplies)
      .set({ createdAt: new Date("2100-01-01") })
      .where(eq(ticketReplies.id, second.reply.id));
    await repository.endorseReply(publicQuestion.ticket.id, second.reply.id, actorId, {
      notes: null,
      markResolved: false
    });
    await createQuestion("Wi-Fi private", "PRIVATE", true);
    await createQuestion("Wi-Fi internal", "AUTHENTICATED", true);
    const unendorsed = await createQuestion("Wi-Fi unanswered", "PUBLIC", false);
    const noReplies = await repository.create({
      title: "Scanner offline",
      description: "The scan button is disabled",
      setup: "Office scanner"
    });
    const other = await createQuestion("Printer offline", "PUBLIC", false);
    await database
      .update(tickets)
      .set({ status: "RESOLVED" })
      .where(eq(tickets.id, other.ticket.id));

    expect(await repository.searchPublicSolutions("Wi-Fi randomly drops!", 10)).toEqual(
      expect.arrayContaining([
        {
          ticketId: publicQuestion.ticket.id,
          title: publicQuestion.ticket.title,
          answer: publicQuestion.reply.body,
          sameQuestion: false
        },
        {
          ticketId: other.ticket.id,
          title: other.ticket.title,
          answer: other.reply.body,
          sameQuestion: false
        }
      ])
    );
    expect(await repository.searchPublicSolutions("printer", 10)).toEqual([
      {
        ticketId: other.ticket.id,
        title: other.ticket.title,
        answer: other.reply.body,
        sameQuestion: false
      }
    ]);
    expect(await repository.searchPublicSolutions("Printer is offline!", 1)).toEqual([
      {
        ticketId: other.ticket.id,
        title: other.ticket.title,
        answer: other.reply.body,
        sameQuestion: true
      }
    ]);
    const related = await repository.searchPublicSolutions("Printer is not offline", 10);
    expect(related).toContainEqual({
      ticketId: other.ticket.id,
      title: other.ticket.title,
      answer: other.reply.body,
      sameQuestion: false
    });
    expect(await repository.searchPublicSolutions("Scanner is offline", 1)).toEqual([
      { ticketId: noReplies.id, title: noReplies.title, answer: null, sameQuestion: true }
    ]);
    expect(await repository.searchPublicSolutions("Wi-Fi unanswered", 1)).toEqual([
      {
        ticketId: unendorsed.ticket.id,
        title: unendorsed.ticket.title,
        answer: null,
        sameQuestion: true
      }
    ]);
    expect(await repository.searchPublicSolutions("unrelated (' !", 10)).toEqual([]);
  });

  it("browses only public questions with positive net votes, highest score first", async () => {
    const repository = new PostgresTicketRepository(database);
    const voters = await database
      .insert(users)
      .values(
        ["first", "second", "third"].map((username) => ({
          username,
          name: username,
          role: "USER" as const,
          passwordHash: "unused"
        }))
      )
      .returning();
    const [popular, answered, unvoted, tied, negative, restricted] = await database
      .insert(tickets)
      .values(
        [
          { title: "Wi-Fi drops" },
          { title: "Scanner stops", status: "RESOLVED" as const },
          { title: "Unvoted printer question" },
          { title: "Mixed votes" },
          { title: "Downvoted question" },
          { title: "Restricted question", visibility: "PRIVATE" as const }
        ].map((question) => ({ description: "Description", setup: "Setup", ...question }))
      )
      .returning();
    await repository.createReply(answered.id, "Restart the scanner.", "SOLUTION");
    await database.insert(ticketVotes).values([
      { ticketId: popular.id, userId: voters[0].id, value: 1 },
      { ticketId: popular.id, userId: voters[1].id, value: 1 },
      { ticketId: popular.id, userId: voters[2].id, value: 1 },
      { ticketId: answered.id, userId: voters[0].id, value: 1 },
      { ticketId: tied.id, userId: voters[0].id, value: 1 },
      { ticketId: tied.id, userId: voters[1].id, value: -1 },
      { ticketId: negative.id, userId: voters[0].id, value: -1 },
      { ticketId: restricted.id, userId: voters[0].id, value: 1 }
    ]);

    const browse = await repository.searchPublicSolutions("", 10);
    expect(browse.map(({ ticketId }) => ticketId)).toEqual([popular.id, answered.id]);
    expect(await repository.searchPublicSolutions("", 1)).toEqual([browse[0]]);
    expect(await repository.searchPublicSolutions(unvoted.title, 10)).toContainEqual({
      ticketId: unvoted.id,
      title: unvoted.title,
      answer: null,
      sameQuestion: true
    });
  });

  it("shows the solution with the most upvotes on a public question", async () => {
    const repository = new PostgresTicketRepository(database);
    const [firstVoter, secondVoter, thirdVoter] = await database
      .insert(users)
      .values([
        { username: "first", name: "First", role: "TECHNICIAN", passwordHash: "unused" },
        { username: "second", name: "Second", role: "USER", passwordHash: "unused" },
        { username: "third", name: "Third", role: "USER", passwordHash: "unused" }
      ])
      .returning();
    const ticket = await repository.create({
      title: "Printer offline",
      description: "Print jobs are stuck.",
      setup: "Office printer"
    });
    const [firstSolution, secondSolution, comment] = await database
      .insert(ticketReplies)
      .values([
        { ticketId: ticket.id, body: "Restart the printer.", kind: "SOLUTION" },
        { ticketId: ticket.id, body: "Reconnect the printer to Wi-Fi.", kind: "SOLUTION" },
        { ticketId: ticket.id, body: "I have this problem too.", kind: "COMMENT" }
      ])
      .returning();
    await database.insert(ticketVotes).values({
      ticketId: ticket.id,
      userId: firstVoter.id,
      value: 1
    });
    await repository.setReplyVote(ticket.id, comment.id, firstVoter.id, 1);
    expect(await repository.searchPublicSolutions("", 5)).toMatchObject([{ answer: null }]);

    await repository.endorseReply(ticket.id, firstSolution.id, firstVoter.id, {
      notes: null,
      markResolved: false
    });
    await repository.setReplyVote(ticket.id, firstSolution.id, firstVoter.id, 1);
    await repository.setReplyVote(ticket.id, secondSolution.id, firstVoter.id, 1);
    await repository.setReplyVote(ticket.id, secondSolution.id, secondVoter.id, 1);
    await repository.setReplyVote(ticket.id, secondSolution.id, thirdVoter.id, -1);
    expect(await repository.searchPublicSolutions("", 5)).toMatchObject([
      { ticketId: ticket.id, answer: secondSolution.body }
    ]);
    expect(await repository.searchPublicSolutions("printer", 5)).toMatchObject([
      { ticketId: ticket.id, answer: secondSolution.body }
    ]);

    await repository.setReplyVote(ticket.id, secondSolution.id, secondVoter.id, -1);
    expect(await repository.searchPublicSolutions("", 5)).toMatchObject([
      { ticketId: ticket.id, answer: firstSolution.body }
    ]);
  });

  it("projects current public profile fields into attributed tickets and replies", async () => {
    const [owner] = await database
      .insert(users)
      .values({
        name: "Original Name",
        username: "profile-owner",
        passwordHash: "unused",
        role: "USER"
      })
      .returning();
    if (!owner) throw new Error("User insert failed");
    const repository = new PostgresTicketRepository(database);
    const profileRepository = new PostgresProfileRepository(database);
    const created = await repository.create(
      { title: "Printer issue", description: "Pages are blank", setup: "Office printer" },
      owner
    );
    await repository.createReply(created.id, "Try another cartridge", "SOLUTION", owner);
    await profileRepository.updateOwn(owner.id, {
      name: "New Name",
      aboutMe: "Help desk volunteer",
      contactEmail: "owner@example.com",
      contactPhone: "+1 555 123 4567",
      publishEmail: true,
      publishPhone: false
    });
    const current = await repository.findById(created.id);
    const [reply] = await repository.listRecentReplies(created.id, 10);
    expect(current?.createdByName).toBe("New Name");
    expect(current?.createdByProfile).toEqual({
      name: "New Name",
      aboutMe: "Help desk volunteer",
      contactEmail: "owner@example.com",
      contactPhone: null,
      avatarUrl: null
    });
    expect(reply?.createdByProfile).toEqual(current?.createdByProfile);

    const anonymous = await repository.create(
      {
        title: "Private attribution",
        description: "Identity hidden",
        setup: "Office printer",
        postAnonymously: true
      },
      owner
    );
    expect((await repository.findById(anonymous.id))?.createdByProfile).toBeNull();
  });

  it("creates attachment metadata with its ticket and retrieves it only by matching IDs", async () => {
    const repository = new PostgresTicketRepository(database);
    const attachmentId = "18b3475e-d17a-4bb0-8c7b-f287a4d79130";
    const created = await repository.create(
      { title: "Screenshot attached", description: "Description", setup: "Setup" },
      null,
      [
        {
          id: attachmentId,
          objectKey: "attachments/random-object-key",
          fileName: "screenshot.png",
          contentType: "image/png",
          sizeBytes: 1234
        }
      ]
    );

    await expect(repository.listAttachments(created.id)).resolves.toMatchObject([
      {
        id: attachmentId,
        ticketId: created.id,
        objectKey: "attachments/random-object-key",
        fileName: "screenshot.png",
        contentType: "image/png",
        sizeBytes: 1234
      }
    ]);
    await expect(repository.findAttachment(created.id, attachmentId)).resolves.toMatchObject({
      id: attachmentId,
      ticketId: created.id
    });
    await expect(
      repository.findAttachment("00000000-0000-4000-8000-000000000000", attachmentId)
    ).resolves.toBeNull();
  });

  it("rolls back ticket creation when attachment metadata cannot be inserted", async () => {
    const repository = new PostgresTicketRepository(database);
    const attachment = {
      id: "18b3475e-d17a-4bb0-8c7b-f287a4d79130",
      objectKey: "attachments/duplicate-object-key",
      fileName: "first.png",
      contentType: "image/png",
      sizeBytes: 1234
    };
    await repository.create(
      { title: "First ticket", description: "Description", setup: "Setup" },
      null,
      [attachment]
    );

    await expect(
      repository.create(
        { title: "Rolled back ticket", description: "Description", setup: "Setup" },
        null,
        [{ ...attachment, id: "2f5bd8f2-e239-44bb-a8ba-c245ac41917d" }]
      )
    ).rejects.toThrow();

    const storedTickets = await database.select().from(tickets).orderBy(asc(tickets.title));
    expect(storedTickets.map((ticket) => ticket.title)).toEqual(["First ticket"]);
  });

  it("lists the most recently created tickets first up to the limit", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = (title: string, createdAt: string) => ({
      title,
      description: "Description",
      setup: "Setup",
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt)
    });
    await database
      .insert(tickets)
      .values([
        ticket("Oldest", "2026-09-27T12:00:00.000Z"),
        ticket("Newest", "2026-09-29T12:00:00.000Z"),
        ticket("Middle", "2026-09-28T12:00:00.000Z")
      ]);

    const listed = await repository.listRecent(2);

    expect(listed.map((listedTicket) => listedTicket.title)).toEqual(["Newest", "Middle"]);
  });

  it("filters tickets by visibility for anonymous users, owners, and technicians", async () => {
    const [owner, otherUser, technician] = await database
      .insert(users)
      .values([
        {
          name: "Ticket Owner",
          username: "ticket.owner",
          passwordHash: "not-used",
          role: "USER"
        },
        {
          name: "Other User",
          username: "other.user",
          passwordHash: "not-used",
          role: "USER"
        },
        {
          name: "IT Technician",
          username: "it.technician",
          passwordHash: "not-used",
          role: "TECHNICIAN"
        }
      ])
      .returning();
    const repository = new PostgresTicketRepository(database);
    const input = { description: "Description", setup: "Setup" };

    await repository.create({ ...input, title: "Public", visibility: "PUBLIC" });
    await repository.create(
      { ...input, title: "Authenticated", visibility: "AUTHENTICATED" },
      owner!
    );
    await repository.create({ ...input, title: "Private owner", visibility: "PRIVATE" }, owner!);
    await repository.create(
      { ...input, title: "Private other", visibility: "PRIVATE" },
      otherUser!
    );

    const titles = async (viewer: { id: string; role: "USER" | "TECHNICIAN" } | null) =>
      (await repository.listRecent(10, viewer)).map((ticket) => ticket.title).sort();

    expect(await titles(null)).toEqual(["Public"]);
    expect(await titles({ id: otherUser!.id, role: "USER" })).toEqual([
      "Authenticated",
      "Private other",
      "Public"
    ]);
    expect(await titles({ id: technician!.id, role: "TECHNICIAN" })).toEqual([
      "Authenticated",
      "Private other",
      "Private owner",
      "Public"
    ]);
  });

  it("filters by visibility before applying priority sorting and the limit", async () => {
    const [owner] = await database
      .insert(users)
      .values({
        name: "Ticket Owner",
        username: "priority.owner",
        passwordHash: "not-used",
        role: "USER"
      })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const input = { description: "Description", setup: "Setup" };

    await repository.create({ ...input, title: "Public low", priority: "LOW" });
    await repository.create(
      { ...input, title: "Private owner high", priority: "HIGH", visibility: "PRIVATE" },
      owner!
    );

    const listed = await repository.listRecent(1, null, "priority");

    expect(listed.map((ticket) => ticket.title)).toEqual(["Public low"]);
  });

  it("sorts by vote score then newest first by default, before applying the limit", async () => {
    const repository = new PostgresTicketRepository(database);
    const voters = await database
      .insert(users)
      .values(
        ["a", "b", "c"].map((name) => ({
          name,
          username: `sort.${name}`,
          passwordHash: "unused",
          role: "USER" as const
        }))
      )
      .returning();
    const ticket = (title: string, createdAt: string) => ({
      title,
      description: "Description",
      setup: "Setup",
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt)
    });
    const [popular, disliked, , , mixed] = await database
      .insert(tickets)
      .values([
        ticket("Popular", "2026-09-26T12:00:00.000Z"),
        ticket("Disliked", "2026-09-30T12:00:00.000Z"),
        ticket("Unvoted older", "2026-09-27T12:00:00.000Z"),
        ticket("Unvoted newer", "2026-09-28T12:00:00.000Z"),
        ticket("Mixed", "2026-09-29T12:00:00.000Z")
      ])
      .returning();
    await database.insert(ticketVotes).values([
      { ticketId: popular!.id, userId: voters[0]!.id, value: 1 },
      { ticketId: popular!.id, userId: voters[1]!.id, value: 1 },
      { ticketId: mixed!.id, userId: voters[0]!.id, value: 1 },
      { ticketId: mixed!.id, userId: voters[1]!.id, value: 1 },
      { ticketId: mixed!.id, userId: voters[2]!.id, value: -1 },
      { ticketId: disliked!.id, userId: voters[0]!.id, value: -1 }
    ]);

    const titles = async (limit: number) =>
      (await repository.listRecent(limit)).map((listed) => listed.title);

    expect(await titles(5)).toEqual([
      "Popular",
      "Mixed",
      "Unvoted newer",
      "Unvoted older",
      "Disliked"
    ]);
    expect(await titles(2)).toEqual(["Popular", "Mixed"]);
    expect((await repository.listRecent(5, null, "votes")).map((listed) => listed.title)).toEqual(
      await titles(5)
    );
  });

  describe("search", () => {
    const base = { description: "Description", setup: "Setup" };
    const all = (...terms: string[]) => ({ terms, match: "all" as const });
    const any = (...terms: string[]) => ({ terms, match: "any" as const });

    async function addReply(ticketId: string, body: string, kind: "SOLUTION" | "COMMENT") {
      const result = await new PostgresTicketRepository(database).createReply(ticketId, body, kind);
      expect(result.type).toBe("created");
    }

    it("matches a term in any ticket field or reply body, ignoring case", async () => {
      const repository = new PostgresTicketRepository(database);
      await repository.create({ ...base, title: "Zebra label PRINTER jams" });
      await repository.create({
        ...base,
        title: "In description",
        description: "The printer hums"
      });
      await repository.create({ ...base, title: "In setup", setup: "HP Printer, Windows 11" });
      await repository.create({
        ...base,
        title: "In additional information",
        additionalInformation: "Tried another printer"
      });
      const solved = await repository.create({ ...base, title: "Solved in a solution" });
      const discussed = await repository.create({ ...base, title: "Mentioned in a comment" });
      await repository.create({ ...base, title: "Unrelated laptop ticket" });
      await addReply(solved.id, "Reinstall the Printer driver.", "SOLUTION");
      await addReply(discussed.id, "Is the printer plugged in?", "COMMENT");

      const found = await repository.listRecent(10, null, "newest", all("printer"));

      expect(found.map((ticket) => ticket.title).sort()).toEqual([
        "In additional information",
        "In description",
        "In setup",
        "Mentioned in a comment",
        "Solved in a solution",
        "Zebra label PRINTER jams"
      ]);
    });

    it("requires every term, which may match in different fields or replies", async () => {
      const repository = new PostgresTicketRepository(database);
      const split = await repository.create({ ...base, title: "Printer problem" });
      await addReply(split.id, "It was offline; restart the spooler.", "SOLUTION");
      await repository.create({ ...base, title: "Printer is offline" });
      await repository.create({ ...base, title: "Printer out of toner" });
      await repository.create({ ...base, title: "VPN is offline" });

      const found = await repository.listRecent(10, null, "newest", all("printer", "offline"));

      expect(found.map((ticket) => ticket.title).sort()).toEqual([
        "Printer is offline",
        "Printer problem"
      ]);
    });

    it("ranks similar tickets by matched terms and then newest first", async () => {
      const repository = new PostgresTicketRepository(database);
      const ticket = (title: string, createdAt: string) => ({
        ...base,
        title,
        createdAt: new Date(createdAt),
        updatedAt: new Date(createdAt)
      });
      await database
        .insert(tickets)
        .values([
          ticket("Printer offline in the library", "2026-09-26T12:00:00.000Z"),
          ticket("Old printer ticket", "2026-09-27T12:00:00.000Z"),
          ticket("New offline ticket", "2026-09-29T12:00:00.000Z"),
          ticket("Unrelated laptop ticket", "2026-09-30T12:00:00.000Z")
        ]);

      // The priority sort is ignored for a similar-ticket search.
      const found = await repository.listRecent(
        10,
        null,
        "priority",
        any("printer", "offline", "library")
      );
      const limited = await repository.listRecent(1, null, "newest", any("printer", "offline"));

      expect(found.map((item) => item.title)).toEqual([
        "Printer offline in the library",
        "New offline ticket",
        "Old printer ticket"
      ]);
      expect(limited.map((item) => item.title)).toEqual(["Printer offline in the library"]);
    });

    it("matches wildcard characters literally and binds hostile text safely", async () => {
      const repository = new PostgresTicketRepository(database);
      await repository.create({ ...base, title: "Disk at 100% on build_server" });
      await repository.create({ ...base, title: "Disk at 100 percent on backup host" });
      await repository.create({ ...base, title: "Path C:\\temp is missing" });

      const titles = async (...terms: string[]) =>
        (await repository.listRecent(10, null, "newest", all(...terms))).map((item) => item.title);

      expect(await titles("build_server")).toEqual(["Disk at 100% on build_server"]);
      expect(await titles("build%server")).toEqual(["Disk at 100% on build_server"]);
      expect(await titles("%")).toEqual(["Disk at 100% on build_server"]);
      expect(await titles("_")).toEqual(["Disk at 100% on build_server"]);
      expect(await titles("\\")).toEqual(["Path C:\\temp is missing"]);
      expect(await titles("c:\\temp")).toEqual(["Path C:\\temp is missing"]);
      expect(await titles("'; drop table tickets; --")).toEqual([]);
      expect(await database.select().from(tickets)).toHaveLength(3);
    });

    it("ignores punctuation in both the search and the ticket text", async () => {
      const repository = new PostgresTicketRepository(database);
      const hyphenated = await repository.create({ ...base, title: "Wi-Fi drops in the library" });
      const plain = await repository.create({ ...base, title: "Guest wifi is slow" });
      const reply = await repository.create({ ...base, title: "Can't sign in" });
      await repository.create({ ...base, title: "Printer out of toner" });
      await addReply(reply.id, "Reset your e-mail password, then rejoin the Wi-Fi.", "SOLUTION");
      const wifiTickets = [plain.title, hyphenated.title, reply.title].sort();

      const titles = async (...terms: string[]) =>
        (await repository.listRecent(10, null, "newest", all(...terms)))
          .map((item) => item.title)
          .sort();

      expect(await titles("wifi")).toEqual(wifiTickets);
      expect(await titles("wi-fi")).toEqual(wifiTickets);
      expect(await titles("WI.FI")).toEqual(wifiTickets);
      expect(await titles("wi", "fi")).toEqual(wifiTickets);
      expect(await titles("email")).toEqual([reply.title]);
      expect(await titles("cant")).toEqual([reply.title]);
      expect(
        (await repository.listRecent(10, null, "newest", any("wifi", "library"))).map(
          (item) => item.title
        )
      ).toEqual([hyphenated.title, reply.title, plain.title]);
    });

    it("finds misspelled words of four or more letters and ranks exact matches first", async () => {
      const repository = new PostgresTicketRepository(database);
      const ticket = (title: string, createdAt: string, priority: "LOW" | "HIGH" = "LOW") => ({
        ...base,
        title,
        priority,
        createdAt: new Date(createdAt),
        updatedAt: new Date(createdAt)
      });
      const [solved] = await database
        .insert(tickets)
        .values([
          ticket("Sign-in loop", "2026-09-25T12:00:00.000Z"),
          ticket("Printer jams on every job", "2026-09-26T12:00:00.000Z"),
          ticket("Pritner will not wake", "2026-09-27T12:00:00.000Z", "HIGH"),
          ticket("Projector shows no signal in room 241", "2026-09-28T12:00:00.000Z"),
          ticket("Monitor flickers", "2026-09-29T12:00:00.000Z")
        ])
        .returning();
      await addReply(solved!.id, "Unplug the projector for a minute.", "SOLUTION");

      const titles = async (search: TicketSearch, sort: "newest" | "priority" = "newest") =>
        (await repository.listRecent(10, null, sort, search)).map((item) => item.title);

      expect(await titles(all("pritner"))).toEqual([
        "Pritner will not wake",
        "Printer jams on every job"
      ]);
      // An exact match stays ahead of a misspelled one, whatever the sort.
      expect(await titles(all("printer"), "priority")).toEqual([
        "Printer jams on every job",
        "Pritner will not wake"
      ]);
      expect(await titles(all("projecter"))).toEqual([
        "Projector shows no signal in room 241",
        "Sign-in loop"
      ]);
      expect(await titles(all("monitr", "flickers"))).toEqual(["Monitor flickers"]);
      expect(await titles(any("projecter", "signal"))).toEqual([
        "Projector shows no signal in room 241",
        "Sign-in loop"
      ]);

      // Short words, numbers, and unrelated words are not matched approximately.
      expect(await titles(all("jbo"))).toEqual([]);
      expect(await titles(all("242"))).toEqual([]);
      expect(await titles(all("2410"))).toEqual([]);
      expect(await titles(all("keyboard"))).toEqual([]);
      expect(await titles(all("promoter"))).toEqual([]);
    });

    it.each([undefined, "open"] as const)(
      "applies visibility to searches with status=%s, including reply-only matches",
      async (status) => {
        const [owner, otherUser, technician] = await database
          .insert(users)
          .values([
            { name: "Ticket Owner", username: "search.owner", passwordHash: "x", role: "USER" },
            { name: "Other User", username: "search.other", passwordHash: "x", role: "USER" },
            { name: "IT Technician", username: "search.it", passwordHash: "x", role: "TECHNICIAN" }
          ])
          .returning();
        const repository = new PostgresTicketRepository(database);
        await repository.create({ ...base, title: "Public badge reader" });
        await repository.create(
          { ...base, title: "Members badge reader", visibility: "AUTHENTICATED" },
          owner!
        );
        const secret = await repository.create(
          { ...base, title: "Private ticket", visibility: "PRIVATE" },
          owner!
        );
        await addReply(secret.id, "Reset the badge reader firmware.", "SOLUTION");

        const titles = async (
          viewer: { id: string; role: "USER" | "TECHNICIAN" } | null,
          search: TicketSearch = all("badge")
        ) =>
          (await repository.listRecent(10, viewer, "newest", search, status))
            .map((item) => item.title)
            .sort();

        expect(await titles(null)).toEqual(["Public badge reader"]);
        expect(await titles(null, any("badge", "firmware"))).toEqual(["Public badge reader"]);
        expect(await titles({ id: otherUser!.id, role: "USER" })).toEqual([
          "Members badge reader",
          "Public badge reader"
        ]);
        expect(await titles({ id: owner!.id, role: "USER" })).toEqual([
          "Members badge reader",
          "Private ticket",
          "Public badge reader"
        ]);
        expect(await titles({ id: technician!.id, role: "TECHNICIAN" })).toEqual([
          "Members badge reader",
          "Private ticket",
          "Public badge reader"
        ]);
      }
    );

    it("filters progress independently of reply closure before sorting and limiting", async () => {
      const repository = new PostgresTicketRepository(database);
      for (const status of ticketStatuses) {
        await database.insert(tickets).values({
          ...base,
          title: "Printer",
          status,
          replyStatus: status === "IN_PROGRESS" ? "CLOSED" : "OPEN",
          priority: status === "COMPLETED" ? "MEDIUM" : status === "RESOLVED" ? "LOW" : "HIGH"
        });
      }
      await database
        .insert(tickets)
        .values({ ...base, title: "Laptop", status: "RESOLVED", priority: "HIGH" });
      const statuses = async (status?: "open" | "closed", limit = 100) =>
        (await repository.listRecent(limit, null, "priority", all("printer"), status)).map(
          (ticket) => ticket.status
        );
      expect((await statuses()).sort()).toEqual([...ticketStatuses].sort());
      expect((await statuses("open")).sort()).toEqual(["IN_PROGRESS", "OPEN", "UNDER_REVIEW"]);
      expect(await statuses("closed")).toEqual(["COMPLETED", "RESOLVED"]);
      expect(await statuses("closed", 1)).toEqual(["COMPLETED"]);
    });

    it("orders equally relevant results by vote score with the default sort", async () => {
      const repository = new PostgresTicketRepository(database);
      const [voter] = await database
        .insert(users)
        .values({ name: "Voter", username: "search.voter", passwordHash: "x", role: "USER" })
        .returning();
      const quiet = await repository.create({ ...base, title: "Printer quiet" });
      const popular = await repository.create({ ...base, title: "Printer popular" });
      await repository.create({ ...base, title: "Pritner newest typo" });
      await database
        .insert(ticketVotes)
        .values({ ticketId: popular.id, userId: voter!.id, value: 1 });

      const found = await repository.listRecent(10, null, undefined, all("printer"));

      expect(found.map((item) => item.title)).toEqual([
        popular.title,
        quiet.title,
        "Pritner newest typo"
      ]);
    });

    it("applies the sort and limit after filtering and matches nothing without terms", async () => {
      const repository = new PostgresTicketRepository(database);
      await repository.create({ ...base, title: "Printer low", priority: "LOW" });
      await repository.create({ ...base, title: "Laptop high", priority: "HIGH" });
      await repository.create({ ...base, title: "Printer high", priority: "HIGH" });

      const byPriority = await repository.listRecent(1, null, "priority", all("printer"));

      expect(byPriority.map((item) => item.title)).toEqual(["Printer high"]);
      expect(await repository.listRecent(10, null, "newest", any())).toEqual([]);
      expect(await repository.listRecent(10, null, "newest", all())).toEqual([]);
    });
  });

  it("sorts by priority then newest first before applying the limit", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = (title: string, priority: TicketPriority, createdAt: string) => ({
      title,
      description: "Description",
      setup: "Setup",
      priority,
      createdAt: new Date(createdAt),
      updatedAt: new Date(createdAt)
    });
    await database
      .insert(tickets)
      .values([
        ticket("Low newest", "LOW", "2026-09-30T12:00:00.000Z"),
        ticket("Medium older", "MEDIUM", "2026-09-26T12:00:00.000Z"),
        ticket("High older", "HIGH", "2026-09-27T12:00:00.000Z"),
        ticket("High newer", "HIGH", "2026-09-29T12:00:00.000Z"),
        ticket("Medium newer", "MEDIUM", "2026-09-28T12:00:00.000Z")
      ]);

    const titles = async (limit: number) =>
      (await repository.listRecent(limit, null, "priority")).map((listed) => listed.title);

    expect(await titles(5)).toEqual([
      "High newer",
      "High older",
      "Medium newer",
      "Medium older",
      "Low newest"
    ]);
    expect(await titles(3)).toEqual(["High newer", "High older", "Medium newer"]);
  });

  it("ranks only visible tickets with positive recent net votes before limiting", async () => {
    const repository = new PostgresTicketRepository(database);
    const voters = await database
      .insert(users)
      .values(
        ["one", "two", "three"].map((name) => ({
          name,
          username: `popular.${name}`,
          passwordHash: "unused",
          role: "USER" as const
        }))
      )
      .returning();
    const create = (title: string, visibility: "PUBLIC" | "PRIVATE" = "PUBLIC") =>
      repository.create({ title, description: "Printer issue", setup: "Printer", visibility });
    const legacy = await create("Legacy printer");
    const expired = await create("Expired printer");
    const neutral = await create("Neutral printer");
    const supported = await create("Supported printer");
    const top = await create("Top printer");
    const secret = await create("Secret printer", "PRIVATE");
    await database.update(tickets).set({ status: "COMPLETED" }).where(eq(tickets.id, supported.id));
    const recent = new Date();
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await database.insert(ticketVotes).values([
      { ticketId: legacy.id, userId: voters[0]!.id, value: 1 },
      { ticketId: expired.id, userId: voters[0]!.id, value: 1, changedAt: old },
      { ticketId: neutral.id, userId: voters[0]!.id, value: 1, changedAt: recent },
      { ticketId: neutral.id, userId: voters[1]!.id, value: -1, changedAt: recent },
      { ticketId: supported.id, userId: voters[0]!.id, value: 1, changedAt: recent },
      { ticketId: top.id, userId: voters[0]!.id, value: 1, changedAt: recent },
      { ticketId: top.id, userId: voters[1]!.id, value: 1, changedAt: recent },
      { ticketId: secret.id, userId: voters[0]!.id, value: 1, changedAt: recent },
      { ticketId: secret.id, userId: voters[1]!.id, value: 1, changedAt: recent },
      { ticketId: secret.id, userId: voters[2]!.id, value: 1, changedAt: recent }
    ]);

    const printerSearch: TicketSearch = { terms: ["printer"], match: "all" };
    expect(
      (await repository.listRecent(1, null, "popular", printerSearch, "closed")).map(
        (ticket) => ticket.id
      )
    ).toEqual([supported.id]);
    expect(
      (await repository.listRecent(10, null, "popular", printerSearch, "open")).map(
        (ticket) => ticket.id
      )
    ).toEqual([top.id]);
    expect(
      (await repository.listRecent(10, null, "popular")).map((ticket) => ticket.title)
    ).toEqual(["Top printer", "Supported printer"]);
    expect((await repository.listRecent(1, null, "popular")).map((ticket) => ticket.title)).toEqual(
      ["Top printer"]
    );
    expect(
      (
        await repository.listRecent(10, null, "popular", { terms: ["supported"], match: "all" })
      ).map((ticket) => ticket.title)
    ).toEqual(["Supported printer"]);
    expect(
      await repository.listRecent(10, null, "popular", { terms: ["legacy"], match: "all" })
    ).toEqual([]);
    expect(
      (await repository.listRecent(10, null, "popular", { terms: ["legacy"], match: "any" })).map(
        (ticket) => ticket.title
      )
    ).toEqual(["Legacy printer"]);
  });

  it("records vote changes without refreshing unchanged votes", async () => {
    const repository = new PostgresTicketRepository(database);
    const [voter] = await database
      .insert(users)
      .values({ name: "Voter", username: "popular.voter", passwordHash: "unused", role: "USER" })
      .returning();
    const ticket = await repository.create({
      title: "Printer",
      description: "Issue",
      setup: "Setup"
    });
    await repository.setTicketVote(ticket.id, voter!.id, 1);
    const old = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await database
      .update(ticketVotes)
      .set({ changedAt: old })
      .where(eq(ticketVotes.ticketId, ticket.id));

    await repository.setTicketVote(ticket.id, voter!.id, 1);
    expect((await database.select().from(ticketVotes))[0]?.changedAt).toEqual(old);
    expect(await repository.listRecent(10, null, "popular")).toEqual([]);

    await repository.setTicketVote(ticket.id, voter!.id, -1);
    expect((await database.select().from(ticketVotes))[0]?.changedAt?.getTime()).toBeGreaterThan(
      old.getTime()
    );
    expect(await repository.listRecent(10, null, "popular")).toEqual([]);

    await repository.setTicketVote(ticket.id, voter!.id, 1);
    expect((await repository.listRecent(10, null, "popular")).map((item) => item.id)).toEqual([
      ticket.id
    ]);
    await repository.setTicketVote(ticket.id, voter!.id, null);
    expect(await repository.listRecent(10, null, "popular")).toEqual([]);
  });

  it("persists and returns every approved ticket status", async () => {
    await database.insert(tickets).values(
      ticketStatuses.map((status, index) => ({
        title: status,
        description: "Description",
        setup: "Setup",
        status,
        createdAt: new Date(`2026-09-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`),
        updatedAt: new Date(`2026-09-${String(index + 1).padStart(2, "0")}T12:00:00.000Z`)
      }))
    );

    const storedStatuses = await database
      .select({ status: tickets.status })
      .from(tickets)
      .orderBy(asc(tickets.createdAt));

    expect(storedStatuses.map((ticket) => ticket.status)).toEqual(ticketStatuses);
  });

  it("advances through each adjacent status up to resolved and updates the timestamp", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });
    const initialUpdatedAt = new Date("2026-09-01T12:00:00.000Z");
    await database
      .update(tickets)
      .set({ replyStatus: "CLOSED", updatedAt: initialUpdatedAt })
      .where(eq(tickets.id, ticket.id));

    for (const status of ["UNDER_REVIEW", "IN_PROGRESS", "RESOLVED"] as const) {
      const result = await repository.updateStatus(ticket.id, status, actorId);

      expect(result).toMatchObject({
        type: "updated",
        ticket: { status, replyStatus: "CLOSED" }
      });
      if (result.type !== "updated") {
        throw new Error("Expected a successful status update");
      }
    }

    const finalTicket = await repository.findById(ticket.id);
    expect(finalTicket?.replyStatus).toBe("CLOSED");
    expect(finalTicket?.updatedAt.getTime()).toBeGreaterThan(initialUpdatedAt.getTime());
  });

  it("rejects skipped, completion, and terminal transitions", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });

    expect(await repository.updateStatus(ticket.id, "IN_PROGRESS", actorId)).toEqual({
      type: "invalid-transition"
    });
    expect(await repository.updateStatus(ticket.id, "UNDER_REVIEW", actorId)).toMatchObject({
      type: "updated",
      ticket: { status: "UNDER_REVIEW" }
    });
    expect(await repository.updateStatus(ticket.id, "RESOLVED", actorId)).toEqual({
      type: "invalid-transition"
    });

    for (const status of ["IN_PROGRESS", "RESOLVED"] as const) {
      expect(await repository.updateStatus(ticket.id, status, actorId)).toMatchObject({
        type: "updated",
        ticket: { status }
      });
    }

    expect(await repository.updateStatus(ticket.id, "COMPLETED", actorId)).toEqual({
      type: "invalid-transition"
    });
    await database.update(tickets).set({ status: "COMPLETED" }).where(eq(tickets.id, ticket.id));
    expect(await repository.updateStatus(ticket.id, "RESOLVED", actorId)).toEqual({
      type: "invalid-transition"
    });
  });

  it("moves a ticket back one stage and notifies its creator", async () => {
    const [owner] = await database
      .insert(users)
      .values({ name: "Owner", username: "back.owner", passwordHash: "not-used", role: "USER" })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create(
      {
        title: "Laptop will not start",
        description: "The power light flashes once.",
        setup: "Framework Laptop 13, Fedora 42"
      },
      owner!
    );
    await database.update(tickets).set({ status: "RESOLVED" }).where(eq(tickets.id, ticket.id));

    expect(await repository.updateStatus(ticket.id, "UNDER_REVIEW", actorId)).toEqual({
      type: "invalid-transition"
    });
    expect(await repository.updateStatus(ticket.id, "IN_PROGRESS", actorId)).toMatchObject({
      type: "updated",
      ticket: { status: "IN_PROGRESS" }
    });
    expect(
      await database.select().from(notifications).where(eq(notifications.ticketId, ticket.id))
    ).toEqual([
      expect.objectContaining({
        userId: owner!.id,
        previousStatus: "RESOLVED",
        newStatus: "IN_PROGRESS"
      })
    ]);
  });

  it("treats the current status as idempotent without changing updatedAt", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });
    const updatedAt = new Date("2026-09-01T12:00:00.000Z");
    await database
      .update(tickets)
      .set({ status: "IN_PROGRESS", updatedAt })
      .where(eq(tickets.id, ticket.id));

    const result = await repository.updateStatus(ticket.id, "IN_PROGRESS", actorId);

    expect(result).toMatchObject({ type: "unchanged", ticket: { status: "IN_PROGRESS" } });
    if (result.type !== "unchanged") {
      throw new Error("Expected an unchanged status update");
    }
    expect(result.ticket.updatedAt).toEqual(updatedAt);
  });

  it("reports an unknown ticket when updating status", async () => {
    const repository = new PostgresTicketRepository(database);

    expect(
      await repository.updateStatus("00000000-0000-4000-8000-000000000000", "UNDER_REVIEW", actorId)
    ).toEqual({ type: "ticket-not-found" });
  });

  it("persists repeated priority changes without modifying unrelated ticket fields", async () => {
    const [owner, technician] = await database
      .insert(users)
      .values([
        {
          name: "Uma User",
          username: "priority.owner",
          passwordHash: "not-used",
          role: "USER"
        },
        {
          name: "Terry Technician",
          username: "priority.technician",
          passwordHash: "not-used",
          role: "TECHNICIAN"
        }
      ])
      .returning();
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create(
      {
        title: "Private completed ticket",
        description: "Description",
        setup: "Setup",
        additionalInformation: "Keep this text",
        priority: "MEDIUM",
        visibility: "PRIVATE"
      },
      owner!,
      [
        {
          id: "18b3475e-d17a-4bb0-8c7b-f287a4d79130",
          objectKey: "attachments/priority-preservation",
          fileName: "screenshot.png",
          contentType: "image/png",
          sizeBytes: 1234
        }
      ]
    );
    const attachmentsBefore = await repository.listAttachments(created.id);
    await repository.setTicketVote(created.id, owner!.id, 1);
    const voteBefore = await repository.getTicketVote(created.id, owner!.id);
    const initialUpdatedAt = new Date("2026-09-01T12:00:00.000Z");
    await database
      .update(tickets)
      .set({
        status: "COMPLETED",
        replyStatus: "CLOSED",
        assignedTechnicianId: technician!.id,
        updatedAt: initialUpdatedAt
      })
      .where(eq(tickets.id, created.id));

    const high = await repository.updatePriority(created.id, "HIGH");
    const low = await repository.updatePriority(created.id, "LOW");
    const stored = await repository.findById(created.id);

    expect(high).toMatchObject({ type: "updated", ticket: { priority: "HIGH" } });
    expect(low).toMatchObject({ type: "updated", ticket: { priority: "LOW" } });
    expect(stored).toMatchObject({
      id: created.id,
      priority: "LOW",
      status: "COMPLETED",
      replyStatus: "CLOSED",
      visibility: "PRIVATE",
      creatorUserId: owner!.id,
      assignedTechnicianId: technician!.id,
      createdByName: "Uma User",
      additionalInformation: "Keep this text"
    });
    expect(await repository.listAttachments(created.id)).toEqual(attachmentsBefore);
    expect(await repository.getTicketVote(created.id, owner!.id)).toEqual(voteBefore);
    expect(stored?.updatedAt.getTime()).toBeGreaterThan(initialUpdatedAt.getTime());
  });

  it("supports every direct priority transition", async () => {
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create({
      title: "Priority transitions",
      description: "Description",
      setup: "Setup",
      priority: "LOW"
    });

    for (const priority of ["MEDIUM", "HIGH", "MEDIUM", "LOW", "HIGH", "LOW"] as const) {
      await expect(repository.updatePriority(created.id, priority)).resolves.toMatchObject({
        type: "updated",
        ticket: { priority }
      });
    }
  });

  it("treats the current priority as idempotent without changing updatedAt", async () => {
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create({
      title: "No-op priority",
      description: "Description",
      setup: "Setup",
      priority: "HIGH"
    });
    const updatedAt = new Date("2026-09-01T12:00:00.000Z");
    await database.update(tickets).set({ updatedAt }).where(eq(tickets.id, created.id));

    const result = await repository.updatePriority(created.id, "HIGH");

    expect(result).toMatchObject({ type: "unchanged", ticket: { priority: "HIGH" } });
    if (result.type !== "unchanged") {
      throw new Error("Expected an unchanged priority update");
    }
    expect(result.ticket.updatedAt).toEqual(updatedAt);
  });

  it("sorts tickets by their updated priority", async () => {
    const repository = new PostgresTicketRepository(database);
    const low = await repository.create({
      title: "Initially low",
      description: "Description",
      setup: "Setup",
      priority: "LOW"
    });
    const high = await repository.create({
      title: "Initially high",
      description: "Description",
      setup: "Setup",
      priority: "HIGH"
    });

    await repository.createReply(low.id, "Printer troubleshooting", "SOLUTION");
    await repository.createReply(high.id, "Printer troubleshooting", "COMMENT");

    await repository.updatePriority(low.id, "HIGH");
    await repository.updatePriority(high.id, "LOW");

    expect(
      (await repository.listRecent(2, null, "priority")).map((ticket) => ticket.title)
    ).toEqual(["Initially low", "Initially high"]);

    // Search must use the current priority even when the match is only in a reply.
    for (const term of ["printer", "pritner"]) {
      const results = await repository.listRecent(1, null, "priority", {
        terms: [term],
        match: "all"
      });
      expect(results.map(({ id, priority }) => ({ id, priority }))).toEqual([
        { id: low.id, priority: "HIGH" }
      ]);
    }
  });

  it("reports an unknown ticket when updating priority", async () => {
    const repository = new PostgresTicketRepository(database);

    await expect(
      repository.updatePriority("00000000-0000-4000-8000-000000000000", "HIGH")
    ).resolves.toEqual({ type: "ticket-not-found" });
  });

  it("finds a ticket by ID and returns null for an unknown ID", async () => {
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });

    expect(await repository.findById(created.id)).toEqual(created);
    expect(await repository.findById("00000000-0000-4000-8000-000000000000")).toBeNull();
  });

  it("returns an attributed creator name unless the ticket was posted anonymously", async () => {
    const [user] = await database
      .insert(users)
      .values({
        name: "Uma User",
        username: "uma",
        passwordHash: "not-used",
        role: "USER"
      })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const input = {
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    };

    const attributed = await repository.create(input, user!);
    const anonymous = await repository.create({ ...input, postAnonymously: true }, user!);
    const storedTickets = await database.select().from(tickets);

    expect(attributed.createdByName).toBe("Uma User");
    expect((await repository.findById(attributed.id))?.createdByName).toBe("Uma User");
    expect(anonymous.createdByName).toBeNull();
    expect((await repository.findById(anonymous.id))?.createdByName).toBeNull();
    expect(storedTickets.map((ticket) => ticket.creatorUserId)).toEqual([user!.id, user!.id]);
  });

  it("persists a reply and lists a ticket's most recent replies oldest first", async () => {
    const repository = new PostgresTicketRepository(database);
    const input = { title: "Title", description: "Description", setup: "Setup" };
    const ticket = await repository.create(input);
    const otherTicket = await repository.create(input);
    await database.insert(ticketReplies).values([
      { ticketId: ticket.id, body: "Second", createdAt: new Date("2026-09-28T12:00:00.000Z") },
      { ticketId: ticket.id, body: "First", createdAt: new Date("2026-09-27T12:00:00.000Z") },
      { ticketId: otherTicket.id, body: "Elsewhere" }
    ]);

    const created = await repository.createReply(ticket.id, "Third");

    expect(created).toMatchObject({
      type: "created",
      reply: {
        ticketId: ticket.id,
        body: "Third",
        kind: "COMMENT",
        endorsements: []
      }
    });
    expect(created.type === "created" && created.reply.createdAt).toBeInstanceOf(Date);
    expect((await repository.listRecentReplies(ticket.id, 10)).map((reply) => reply.body)).toEqual([
      "First",
      "Second",
      "Third"
    ]);
    expect((await repository.listRecentReplies(ticket.id, 2)).map((reply) => reply.body)).toEqual([
      "Second",
      "Third"
    ]);
  });

  it("attributes signed-in replies and preserves them as anonymous after creator deletion", async () => {
    const [creator] = await database
      .insert(users)
      .values({ name: "Uma User", username: "uma", passwordHash: "not-used", role: "USER" })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Title",
      description: "Description",
      setup: "Setup"
    });

    const created = await repository.createReply(ticket.id, "Named comment", "COMMENT", creator!);

    expect(created).toMatchObject({
      type: "created",
      reply: { createdByName: "Uma User" }
    });
    expect(await repository.listRecentReplies(ticket.id, 10)).toMatchObject([
      { body: "Named comment", createdByName: "Uma User" }
    ]);

    await database.delete(users).where(eq(users.id, creator!.id));

    expect(await repository.listRecentReplies(ticket.id, 10)).toMatchObject([
      { body: "Named comment", createdByName: null }
    ]);
  });

  it("stores a reply as a comment when no kind is given", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Title",
      description: "Description",
      setup: "Setup"
    });

    const [stored] = await database
      .insert(ticketReplies)
      .values({ ticketId: ticket.id, body: "Stored before reply kinds existed" })
      .returning();

    expect(stored?.kind).toBe("COMMENT");
  });

  it("rejects a reply to a ticket that does not exist", async () => {
    const repository = new PostgresTicketRepository(database);

    await expect(
      repository.createReply("00000000-0000-4000-8000-000000000000", "Orphan")
    ).resolves.toEqual({
      type: "ticket-not-found"
    });
  });

  it("lets the stored owner close and reopen replies without changing progress", async () => {
    const [owner] = await database
      .insert(users)
      .values({ name: "Uma User", username: "uma", passwordHash: "not-used", role: "USER" })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create(
      { title: "Title", description: "Description", setup: "Setup", postAnonymously: true },
      owner!
    );

    const closed = await repository.updateReplyStatus(ticket.id, owner!.id, "CLOSED");
    const deniedReply = await repository.createReply(ticket.id, "Too late", "SOLUTION");
    const reopened = await repository.updateReplyStatus(ticket.id, owner!.id, "OPEN");
    const acceptedReply = await repository.createReply(ticket.id, "Try again", "SOLUTION");

    expect(closed).toMatchObject({
      type: "updated",
      ticket: { replyStatus: "CLOSED", status: "OPEN", priority: "MEDIUM" }
    });
    expect(deniedReply).toEqual({ type: "ticket-closed" });
    expect(reopened).toMatchObject({
      type: "updated",
      ticket: { replyStatus: "OPEN", status: "OPEN", priority: "MEDIUM" }
    });
    expect(acceptedReply).toMatchObject({
      type: "created",
      reply: { kind: "SOLUTION", endorsements: [] }
    });
  });

  it("lets only the stored owner confirm a resolved ticket as completed", async () => {
    const [owner, other] = await database
      .insert(users)
      .values([
        { name: "Uma User", username: "uma", passwordHash: "not-used", role: "USER" },
        { name: "Oliver Other", username: "oliver", passwordHash: "not-used", role: "USER" }
      ])
      .returning();
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create(
      { title: "Title", description: "Description", setup: "Setup" },
      owner!
    );
    const anonymous = await repository.create({
      title: "Anonymous",
      description: "Description",
      setup: "Setup"
    });

    expect(await repository.completeTicket(ticket.id, owner!.id)).toEqual({
      type: "invalid-transition"
    });

    const resolvedAt = new Date("2026-09-01T12:00:00.000Z");
    await database
      .update(tickets)
      .set({ status: "RESOLVED", updatedAt: resolvedAt })
      .where(eq(tickets.id, ticket.id));

    expect(await repository.completeTicket(ticket.id, other!.id)).toEqual({ type: "not-owner" });
    expect(await repository.completeTicket(anonymous.id, owner!.id)).toEqual({
      type: "not-owner"
    });
    expect(
      await repository.completeTicket("00000000-0000-4000-8000-000000000000", owner!.id)
    ).toEqual({ type: "ticket-not-found" });

    const completed = await repository.completeTicket(ticket.id, owner!.id);
    expect(completed).toMatchObject({
      type: "updated",
      ticket: { status: "COMPLETED", replyStatus: "OPEN" }
    });
    if (completed.type !== "updated") {
      throw new Error("Expected the ticket to be completed");
    }
    expect(completed.ticket.updatedAt.getTime()).toBeGreaterThan(resolvedAt.getTime());

    expect(await repository.completeTicket(ticket.id, owner!.id)).toMatchObject({
      type: "unchanged",
      ticket: { status: "COMPLETED", updatedAt: completed.ticket.updatedAt }
    });
    expect(await repository.updateStatus(ticket.id, "RESOLVED", actorId)).toEqual({
      type: "invalid-transition"
    });
  });

  it("assigns, reassigns, and unassigns technicians without changing status", async () => {
    const [firstTechnician, secondTechnician] = await database
      .insert(users)
      .values([
        {
          name: "First Technician",
          username: "first.tech",
          passwordHash: "not-used",
          role: "TECHNICIAN"
        },
        {
          name: "Second Technician",
          username: "second.tech",
          passwordHash: "not-used",
          role: "TECHNICIAN"
        }
      ])
      .returning();
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create(
      {
        title: "Laptop will not start",
        description: "The power light flashes once.",
        setup: "Framework Laptop 13, Fedora 42"
      },
      firstTechnician!
    );

    const assigned = await repository.assignTechnician(
      created.id,
      firstTechnician!.id,
      firstTechnician!.id
    );
    const reassigned = await repository.assignTechnician(
      created.id,
      secondTechnician!.id,
      firstTechnician!.id
    );
    const reassignedReads = [
      await repository.findById(created.id),
      ...(await repository.listRecent(10))
    ];
    const unassigned = await repository.assignTechnician(created.id, null, firstTechnician!.id);

    expect(created.assignedTechnicianName).toBeNull();
    expect(assigned).toMatchObject({
      type: "updated",
      ticket: {
        assignedTechnicianId: firstTechnician!.id,
        assignedTechnicianName: "First Technician",
        status: "OPEN"
      }
    });
    expect(reassigned).toMatchObject({
      type: "updated",
      ticket: {
        assignedTechnicianId: secondTechnician!.id,
        assignedTechnicianName: "Second Technician",
        createdByName: "First Technician",
        status: "OPEN"
      }
    });
    expect(reassignedReads).toEqual([
      expect.objectContaining({ id: created.id, assignedTechnicianName: "Second Technician" }),
      expect.objectContaining({ id: created.id, assignedTechnicianName: "Second Technician" })
    ]);
    expect(unassigned).toMatchObject({
      type: "updated",
      ticket: {
        assignedTechnicianId: null,
        assignedTechnicianName: null,
        createdByName: "First Technician",
        status: "OPEN"
      }
    });
  });

  it("rejects assignment to a regular user", async () => {
    const [regularUser] = await database
      .insert(users)
      .values({
        name: "Uma User",
        username: "uma",
        passwordHash: "not-used",
        role: "USER"
      })
      .returning();
    const repository = new PostgresTicketRepository(database);
    const created = await repository.create({
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42"
    });

    const result = await repository.assignTechnician(created.id, regularUser!.id, actorId);

    expect(result).toEqual({ type: "invalid-technician" });
  });

  it("reports an unknown ticket", async () => {
    const repository = new PostgresTicketRepository(database);

    const result = await repository.assignTechnician(
      "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      null,
      actorId
    );

    expect(result).toEqual({ type: "ticket-not-found" });
  });

  describe("assignment notifications", () => {
    async function setUp() {
      const [ana, ben, cal] = await database
        .insert(users)
        .values(
          ["Ana", "Ben", "Cal"].map((name) => ({
            name: `${name} Technician`,
            username: name.toLowerCase(),
            passwordHash: "not-used",
            role: "TECHNICIAN" as const
          }))
        )
        .returning();
      const repository = new PostgresTicketRepository(database);
      const ticket = await repository.create({
        title: "Printer offline",
        description: "The lab printer is offline.",
        setup: "Lab printer"
      });
      return { ana: ana!, ben: ben!, cal: cal!, repository, ticket };
    }

    async function assignmentNotifications() {
      const rows = await database
        .select({
          userId: notifications.userId,
          ticketId: notifications.ticketId,
          type: notifications.type,
          previousStatus: notifications.previousStatus,
          newStatus: notifications.newStatus
        })
        .from(notifications)
        .orderBy(asc(notifications.createdAt), asc(notifications.type));
      return rows;
    }

    it("notifies the new assignee but not a technician who assigns themselves", async () => {
      const { ana, ben, repository, ticket } = await setUp();

      await repository.assignTechnician(ticket.id, ben.id, ana.id);
      await repository.assignTechnician(ticket.id, ben.id, ana.id);

      expect(await assignmentNotifications()).toEqual([
        {
          userId: ben.id,
          ticketId: ticket.id,
          type: "ASSIGNED",
          previousStatus: null,
          newStatus: null
        }
      ]);
    });

    it("notifies both the previous and the new assignee on reassignment", async () => {
      const { ana, ben, cal, repository, ticket } = await setUp();
      await repository.assignTechnician(ticket.id, ben.id, ben.id);

      await repository.assignTechnician(ticket.id, cal.id, ana.id);

      expect(await assignmentNotifications()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ userId: ben.id, type: "UNASSIGNED" }),
          expect.objectContaining({ userId: cal.id, type: "ASSIGNED" })
        ])
      );
      expect(await assignmentNotifications()).toHaveLength(2);
    });

    it("notifies only the previous assignee when someone takes the ticket or unassigns it", async () => {
      const { ana, ben, cal, repository, ticket } = await setUp();
      await repository.assignTechnician(ticket.id, ben.id, ben.id);

      await repository.assignTechnician(ticket.id, cal.id, cal.id);
      await repository.assignTechnician(ticket.id, null, ana.id);

      expect(await assignmentNotifications()).toEqual([
        expect.objectContaining({ userId: ben.id, type: "UNASSIGNED" }),
        expect.objectContaining({ userId: cal.id, type: "UNASSIGNED" })
      ]);
    });

    it("writes no notification for a rejected assignment", async () => {
      const { ana, repository, ticket } = await setUp();
      const [regularUser] = await database
        .insert(users)
        .values({ name: "Uma User", username: "uma", passwordHash: "not-used", role: "USER" })
        .returning();

      await repository.assignTechnician(ticket.id, regularUser!.id, ana.id);
      await repository.assignTechnician("cc04d84c-9aee-4d35-8af3-999d861aaed6", ana.id, ana.id);

      expect(await assignmentNotifications()).toEqual([]);
    });

    it("rejects assignment notifications with statuses and status changes without them", async () => {
      const { ana, ticket } = await setUp();

      await expect(
        database.insert(notifications).values({
          userId: ana.id,
          ticketId: ticket.id,
          type: "ASSIGNED",
          previousStatus: "OPEN",
          newStatus: "UNDER_REVIEW"
        })
      ).rejects.toThrow();
      await expect(
        database.insert(notifications).values({ userId: ana.id, ticketId: ticket.id })
      ).rejects.toThrow();
    });
  });
  it("persists account votes, switches/removes them, and keeps viewer state private", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({ title: "Voting", description: "Test", setup: "Test" });
    const reply = await createdReply(repository, ticket.id, "Try a restart");
    const [first, second] = await database
      .insert(users)
      .values([
        { name: "First", username: "vote.first", passwordHash: "unused", role: "USER" as const },
        {
          name: "Second",
          username: "vote.second",
          passwordHash: "unused",
          role: "TECHNICIAN" as const
        }
      ])
      .returning();
    await Promise.all(
      Array.from({ length: 5 }, () => repository.setReplyVote(ticket.id, reply.id, first!.id, 1))
    );
    expect(await database.select().from(ticketReplyVotes)).toHaveLength(1);
    await repository.setReplyVote(ticket.id, reply.id, second!.id, -1);
    expect(await repository.listRecentReplies(ticket.id, 10, first!.id)).toMatchObject([
      { upvotes: 1, downvotes: 1, userVote: 1 }
    ]);
    expect(await repository.listRecentReplies(ticket.id, 10, second!.id)).toMatchObject([
      { upvotes: 1, downvotes: 1, userVote: -1 }
    ]);
    expect(await repository.listRecentReplies(ticket.id, 10)).toMatchObject([
      { upvotes: 1, downvotes: 1, userVote: null }
    ]);
    expect(await repository.setReplyVote(ticket.id, reply.id, first!.id, -1)).toEqual({
      type: "updated",
      vote: { upvotes: 0, downvotes: 2, userVote: -1 }
    });
    await repository.setReplyVote(ticket.id, reply.id, first!.id, null);
    expect(await repository.setReplyVote(ticket.id, reply.id, first!.id, null)).toEqual({
      type: "updated",
      vote: { upvotes: 0, downvotes: 1, userVote: null }
    });
    const storedTicket = await repository.findById(ticket.id);
    expect(storedTicket!.updatedAt).toEqual(ticket.updatedAt);
  });

  it("rejects cross-ticket voting and invalid database vote values", async () => {
    const repository = new PostgresTicketRepository(database);
    const input = { title: "Voting", description: "Test", setup: "Test" };
    const ticket = await repository.create(input);
    const other = await repository.create(input);
    const reply = await createdReply(repository, ticket.id, "Reply");
    const [user] = await database
      .insert(users)
      .values({ name: "Voter", username: "voter", passwordHash: "unused", role: "USER" })
      .returning();
    expect(await repository.setReplyVote(other.id, reply.id, user!.id, 1)).toEqual({
      type: "reply-not-found"
    });
    expect(await repository.setReplyVote(other.id, reply.id, user!.id, null)).toEqual({
      type: "reply-not-found"
    });
    expect(await database.select().from(ticketReplyVotes)).toHaveLength(0);
    await expect(
      database.insert(ticketReplyVotes).values({ replyId: reply.id, userId: user!.id, value: 0 })
    ).rejects.toThrow();
    await repository.setReplyVote(ticket.id, reply.id, user!.id, 1);
    await database.delete(users);
    expect(await database.select().from(ticketReplyVotes)).toHaveLength(0);
  });
  it("persists independent ticket votes, serializes duplicates, and isolates each viewer", async () => {
    const repository = new PostgresTicketRepository(database);
    const ticket = await repository.create({
      title: "Ticket votes",
      description: "Test",
      setup: "Test"
    });
    const reply = await createdReply(repository, ticket.id, "Reply");
    const [first, second] = await database
      .insert(users)
      .values([
        { name: "First", username: "ticket.first", passwordHash: "unused", role: "USER" as const },
        {
          name: "Second",
          username: "ticket.second",
          passwordHash: "unused",
          role: "TECHNICIAN" as const
        }
      ])
      .returning();
    expect(await repository.getTicketVote(ticket.id)).toEqual({
      upvotes: 0,
      downvotes: 0,
      userVote: null
    });
    await Promise.all(
      Array.from({ length: 5 }, () => repository.setTicketVote(ticket.id, first!.id, 1))
    );
    expect(await database.select().from(ticketVotes)).toHaveLength(1);
    await repository.setTicketVote(ticket.id, second!.id, -1);
    await repository.setReplyVote(ticket.id, reply.id, first!.id, -1);
    expect(await repository.getTicketVote(ticket.id, first!.id)).toEqual({
      upvotes: 1,
      downvotes: 1,
      userVote: 1
    });
    expect(await repository.getTicketVote(ticket.id, second!.id)).toEqual({
      upvotes: 1,
      downvotes: 1,
      userVote: -1
    });
    expect(await repository.getTicketVote(ticket.id)).toEqual({
      upvotes: 1,
      downvotes: 1,
      userVote: null
    });
    expect(await repository.listTicketVotes([ticket.id], first!.id)).toEqual([
      { ticketId: ticket.id, upvotes: 1, downvotes: 1, userVote: 1 }
    ]);
    expect(await repository.listTicketVotes([ticket.id])).toEqual([
      { ticketId: ticket.id, upvotes: 1, downvotes: 1, userVote: null }
    ]);
    expect(await repository.listTicketVotes([])).toEqual([]);
    const unvoted = await repository.create({
      title: "Unvoted",
      description: "Test",
      setup: "Test"
    });
    expect(await repository.listTicketVotes([unvoted.id], first!.id)).toEqual([
      { ticketId: unvoted.id, upvotes: 0, downvotes: 0, userVote: null }
    ]);

    expect(await repository.setTicketVote(ticket.id, first!.id, -1)).toEqual({
      type: "updated",
      vote: { upvotes: 0, downvotes: 2, userVote: -1 }
    });
    await repository.setTicketVote(ticket.id, first!.id, null);
    expect(await repository.setTicketVote(ticket.id, first!.id, null)).toEqual({
      type: "updated",
      vote: { upvotes: 0, downvotes: 1, userVote: null }
    });
    expect(await repository.listRecentReplies(ticket.id, 10, first!.id)).toMatchObject([
      { upvotes: 0, downvotes: 1, userVote: -1 }
    ]);
    expect((await repository.findById(ticket.id))!.updatedAt).toEqual(ticket.updatedAt);
  });

  it("rejects absent tickets and invalid ticket-vote values and cascades deletion", async () => {
    const repository = new PostgresTicketRepository(database);
    const absentId = "00000000-0000-4000-8000-000000000000";
    const [user] = await database
      .insert(users)
      .values({ name: "Voter", username: "ticket.voter", passwordHash: "unused", role: "USER" })
      .returning();
    expect(await repository.getTicketVote(absentId)).toBeNull();
    expect(await repository.setTicketVote(absentId, user!.id, 1)).toEqual({
      type: "ticket-not-found"
    });
    const ticket = await repository.create({ title: "Votes", description: "Test", setup: "Test" });
    await expect(
      database.insert(ticketVotes).values({ ticketId: ticket.id, userId: user!.id, value: 0 })
    ).rejects.toThrow();
    await repository.setTicketVote(ticket.id, user!.id, 1);
    await database.delete(tickets);
    expect(await database.select().from(ticketVotes)).toHaveLength(0);
  });

  describe("solution endorsements", () => {
    const input = { title: "Printer offline", description: "Description", setup: "Setup" };

    async function seed(status: (typeof ticketStatuses)[number] = "IN_PROGRESS") {
      const [owner, technician, otherTechnician] = await database
        .insert(users)
        .values([
          { name: "Ticket Owner", username: "owner", passwordHash: "x", role: "USER" },
          { name: "Dana Lee", username: "dana", passwordHash: "x", role: "TECHNICIAN" },
          { name: "Sam Park", username: "sam", passwordHash: "x", role: "TECHNICIAN" }
        ])
        .returning();
      const repository = new PostgresTicketRepository(database);
      const ticket = await repository.create(input, owner!);
      await database.update(tickets).set({ status }).where(eq(tickets.id, ticket.id));
      const solutionResult = await repository.createReply(
        ticket.id,
        "Reinstall the driver.",
        "SOLUTION"
      );
      const commentResult = await repository.createReply(ticket.id, "Same here.");
      if (solutionResult.type !== "created" || commentResult.type !== "created") {
        throw new Error("Endorsement seed replies were not created");
      }

      return {
        repository,
        owner: owner!,
        technician: technician!,
        otherTechnician: otherTechnician!,
        ticket,
        solution: solutionResult.reply,
        comment: commentResult.reply
      };
    }

    it("creates, replaces, and lists one endorsement per technician", async () => {
      const { repository, technician, otherTechnician, ticket, solution } = await seed();

      const first = await repository.endorseReply(ticket.id, solution.id, technician.id, {
        notes: "Use v4.2.",
        markResolved: false
      });
      await repository.endorseReply(ticket.id, solution.id, otherTechnician.id, {
        notes: null,
        markResolved: false
      });
      const replaced = await repository.endorseReply(ticket.id, solution.id, technician.id, {
        notes: "Use v4.3.",
        markResolved: false
      });

      expect(first).toMatchObject({ type: "endorsed", ticket: { status: "IN_PROGRESS" } });
      expect(replaced.type).toBe("endorsed");
      expect(await database.select().from(replyEndorsements)).toHaveLength(2);
      const [listed] = (await repository.listRecentReplies(ticket.id, 10)).filter(
        (reply) => reply.id === solution.id
      );
      expect(listed?.kind).toBe("SOLUTION");
      expect(listed?.endorsements).toMatchObject([
        { technicianId: technician.id, technicianName: "Dana Lee", notes: "Use v4.3." },
        { technicianId: otherTechnician.id, technicianName: "Sam Park", notes: null }
      ]);
      expect(listed!.endorsements[0]!.updatedAt.getTime()).toBeGreaterThanOrEqual(
        listed!.endorsements[0]!.createdAt.getTime()
      );
    });

    it("rejects comments and replies that belong to another ticket", async () => {
      const { repository, technician, ticket, solution, comment } = await seed();
      const otherTicket = await repository.create(input);
      const endorse = { notes: null, markResolved: false };

      expect(await repository.endorseReply(ticket.id, comment.id, technician.id, endorse)).toEqual({
        type: "not-a-solution"
      });
      expect(
        await repository.endorseReply(otherTicket.id, solution.id, technician.id, endorse)
      ).toEqual({ type: "reply-not-found" });
      expect(await database.select().from(replyEndorsements)).toEqual([]);
    });

    it("resolves an in-progress ticket and notifies its owner in the same transaction", async () => {
      const { repository, owner, technician, ticket, solution } = await seed("IN_PROGRESS");

      const result = await repository.endorseReply(ticket.id, solution.id, technician.id, {
        notes: null,
        markResolved: true
      });

      expect(result).toMatchObject({ type: "endorsed", ticket: { status: "RESOLVED" } });
      expect(await database.select().from(notifications)).toMatchObject([
        {
          userId: owner.id,
          ticketId: ticket.id,
          previousStatus: "IN_PROGRESS",
          newStatus: "RESOLVED"
        }
      ]);
      expect(await database.select().from(replyEndorsements)).toHaveLength(1);
    });

    it("writes nothing when marking resolved would skip a stage", async () => {
      const { repository, technician, ticket, solution } = await seed("OPEN");

      const result = await repository.endorseReply(ticket.id, solution.id, technician.id, {
        notes: "Try this",
        markResolved: true
      });

      expect(result).toEqual({ type: "invalid-transition" });
      expect(await database.select().from(replyEndorsements)).toEqual([]);
      expect(await database.select().from(notifications)).toEqual([]);
      expect((await repository.findById(ticket.id))?.status).toBe("OPEN");
    });

    it("endorses an already resolved ticket without another notification", async () => {
      const { repository, technician, ticket, solution } = await seed("RESOLVED");

      const result = await repository.endorseReply(ticket.id, solution.id, technician.id, {
        notes: null,
        markResolved: true
      });

      expect(result).toMatchObject({ type: "endorsed", ticket: { status: "RESOLVED" } });
      expect(await database.select().from(notifications)).toEqual([]);
    });

    it("withdraws only the caller's endorsement on the matching ticket", async () => {
      const { repository, technician, otherTechnician, ticket, solution } = await seed();
      const otherTicket = await repository.create(input);
      const endorse = { notes: null, markResolved: false };
      await repository.endorseReply(ticket.id, solution.id, technician.id, endorse);
      await repository.endorseReply(ticket.id, solution.id, otherTechnician.id, endorse);

      expect(
        await repository.withdrawEndorsement(otherTicket.id, solution.id, technician.id)
      ).toEqual({ type: "endorsement-not-found" });
      expect(await repository.withdrawEndorsement(ticket.id, solution.id, technician.id)).toEqual({
        type: "withdrawn"
      });
      expect(await repository.withdrawEndorsement(ticket.id, solution.id, technician.id)).toEqual({
        type: "endorsement-not-found"
      });
      expect(await database.select().from(replyEndorsements)).toMatchObject([
        { technicianId: otherTechnician.id }
      ]);
    });

    it("removes endorsements with their technician or ticket", async () => {
      const { repository, technician, otherTechnician, ticket, solution } = await seed();
      const endorse = { notes: null, markResolved: false };
      await repository.endorseReply(ticket.id, solution.id, technician.id, endorse);
      await repository.endorseReply(ticket.id, solution.id, otherTechnician.id, endorse);

      await database.delete(users).where(eq(users.id, technician.id));
      expect(await database.select().from(replyEndorsements)).toHaveLength(1);

      await database.delete(tickets).where(eq(tickets.id, ticket.id));
      expect(await database.select().from(replyEndorsements)).toEqual([]);
    });
  });
});

async function createdReply(repository: PostgresTicketRepository, ticketId: string, body: string) {
  const result = await repository.createReply(ticketId, body);
  if (result.type !== "created") throw new Error("Vote seed reply was not created");
  return result.reply;
}
