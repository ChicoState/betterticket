import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../app.js";
import type { AuthenticatedUser } from "../auth/auth-contract.js";
import type { AuthRepository } from "../auth/auth-repository.js";
import type { NotificationRepository } from "../notifications/notification-repository.js";
import type { SettingsRepository } from "../settings/settings-repository.js";
import type { TicketRepository } from "../tickets/ticket-repository.js";
import {
  InvalidTicketUpdateCursorError,
  type TicketUpdateRepository
} from "./ticket-update-repository.js";

const owner: AuthenticatedUser = {
  id: "bb97588e-0e8b-49e1-980b-4b9207121898",
  name: "Uma User",
  username: "uma",
  role: "USER"
};

const authRepository: AuthRepository = {
  createSession: vi.fn(),
  findUserBySession: async (token) => (token === "owner-session" ? owner : null),
  deleteSession: vi.fn(),
  createUser: vi.fn(),
  setUserRole: vi.fn(),
  listTechnicians: vi.fn()
};

const ticketRepository = {} as TicketRepository;
const notificationRepository = {} as NotificationRepository;
const settingsRepository = {} as SettingsRepository;

describe("ticket update routes", () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  function buildUpdateApp(overrides: Partial<TicketUpdateRepository> = {}) {
    const updateRepository: TicketUpdateRepository = {
      listActive: vi.fn().mockResolvedValue({ updates: [], nextCursor: null }),
      getDetails: vi.fn().mockResolvedValue(null),
      markRead: vi.fn().mockResolvedValue(false),
      ...overrides
    };
    const app = buildApp({
      authRepository,
      ticketRepository,
      notificationRepository,
      settingsRepository,
      updateRepository,
      logger: false
    });
    apps.push(app);
    return { app, updateRepository };
  }

  it.each([
    ["GET", "/api/ticket-updates"],
    ["GET", "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6"],
    ["POST", "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6/read"]
  ] as const)("%s %s requires a valid session", async (method, url) => {
    const { app, updateRepository } = buildUpdateApp();

    const response = await app.inject({
      method,
      url,
      headers: { cookie: "betterticket_session=expired" },
      ...(method === "POST" ? { payload: { seenThrough: "2026-12-01T20:00:00.000Z" } } : {})
    });

    expect(response.statusCode).toBe(401);
    expect(updateRepository.listActive).not.toHaveBeenCalled();
    expect(updateRepository.getDetails).not.toHaveBeenCalled();
    expect(updateRepository.markRead).not.toHaveBeenCalled();
  });

  it("lists the session owner's active tickets with bounded pagination", async () => {
    const latestActivityAt = new Date("2026-12-01T19:00:00.000Z");
    const listActive = vi.fn<TicketUpdateRepository["listActive"]>().mockResolvedValue({
      updates: [
        {
          ticketId: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
          title: "Printer offline",
          status: "IN_PROGRESS",
          priority: "HIGH",
          latestActivityAt,
          newSolutionCount: 2,
          newCommentCount: 3,
          hasStatusChange: true
        }
      ],
      nextCursor: "next-page"
    });
    const { app } = buildUpdateApp({ listActive });

    const response = await app.inject({
      method: "GET",
      url: "/api/ticket-updates?limit=12&cursor=current-page",
      headers: { cookie: "betterticket_session=owner-session" }
    });

    expect(response.statusCode).toBe(200);
    expect(listActive).toHaveBeenCalledWith(owner.id, { limit: 12, cursor: "current-page" });
    expect(response.json()).toEqual({
      tickets: [
        {
          ticketId: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
          title: "Printer offline",
          status: "IN_PROGRESS",
          priority: "HIGH",
          latestActivityAt: "2026-12-01T19:00:00.000Z",
          newSolutionCount: 2,
          newCommentCount: 3,
          hasStatusChange: true
        }
      ],
      nextCursor: "next-page"
    });
  });

  it("returns grouped unseen details for an owned active ticket", async () => {
    const getDetails = vi.fn<TicketUpdateRepository["getDetails"]>().mockResolvedValue({
      ticketId: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      solutions: [
        {
          id: "5d4c1f0e-6f0a-4a57-9d0b-3a0b6a1f2c11",
          body: "Restart the print spooler.",
          createdByName: "Terry Technician",
          createdAt: new Date("2026-12-01T18:00:00.000Z")
        }
      ],
      statusChange: {
        previousStatus: "OPEN",
        newStatus: "IN_PROGRESS",
        createdAt: new Date("2026-12-01T19:00:00.000Z")
      },
      newCommentCount: 4,
      seenThrough: new Date("2026-12-01T19:00:00.000Z")
    });
    const { app } = buildUpdateApp({ getDetails });

    const response = await app.inject({
      method: "GET",
      url: "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6",
      headers: { cookie: "betterticket_session=owner-session" }
    });

    expect(response.statusCode).toBe(200);
    expect(getDetails).toHaveBeenCalledWith(owner.id, "cc04d84c-9aee-4d35-8af3-999d861aaed6");
    expect(response.json()).toEqual({
      ticketId: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      solutions: [
        {
          id: "5d4c1f0e-6f0a-4a57-9d0b-3a0b6a1f2c11",
          body: "Restart the print spooler.",
          createdByName: "Terry Technician",
          createdAt: "2026-12-01T18:00:00.000Z"
        }
      ],
      statusChange: {
        previousStatus: "OPEN",
        newStatus: "IN_PROGRESS",
        createdAt: "2026-12-01T19:00:00.000Z"
      },
      newCommentCount: 4,
      seenThrough: "2026-12-01T19:00:00.000Z"
    });
  });

  it("uses the same not-found response for missing, inactive, and non-owned tickets", async () => {
    const { app } = buildUpdateApp();

    const response = await app.inject({
      method: "GET",
      url: "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6",
      headers: { cookie: "betterticket_session=owner-session" }
    });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: { code: "NOT_FOUND", message: "The ticket update was not found" }
    });
  });

  it("marks one owned ticket read through a validated timestamp", async () => {
    const markRead = vi.fn<TicketUpdateRepository["markRead"]>().mockResolvedValue(true);
    const { app } = buildUpdateApp({ markRead });

    const response = await app.inject({
      method: "POST",
      url: "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6/read",
      headers: { cookie: "betterticket_session=owner-session" },
      payload: { seenThrough: "2026-12-01T19:00:00.000Z" }
    });

    expect(response.statusCode).toBe(204);
    expect(markRead).toHaveBeenCalledWith(
      owner.id,
      "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      new Date("2026-12-01T19:00:00.000Z")
    );
  });

  it("rejects invalid list and read inputs at the boundary", async () => {
    const { app, updateRepository } = buildUpdateApp();

    const [list, read] = await Promise.all([
      app.inject({
        method: "GET",
        url: "/api/ticket-updates?limit=51",
        headers: { cookie: "betterticket_session=owner-session" }
      }),
      app.inject({
        method: "POST",
        url: "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6/read",
        headers: { cookie: "betterticket_session=owner-session" },
        payload: { seenThrough: "not-a-date" }
      })
    ]);

    expect(list.statusCode).toBe(400);
    expect(read.statusCode).toBe(400);
    expect(updateRepository.listActive).not.toHaveBeenCalled();
    expect(updateRepository.markRead).not.toHaveBeenCalled();
  });

  it("returns a validation error for a malformed opaque cursor", async () => {
    const listActive = vi
      .fn<TicketUpdateRepository["listActive"]>()
      .mockRejectedValue(new InvalidTicketUpdateCursorError("invalid cursor"));
    const { app } = buildUpdateApp({ listActive });

    const response = await app.inject({
      method: "GET",
      url: "/api/ticket-updates?cursor=not-a-cursor",
      headers: { cookie: "betterticket_session=owner-session" }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: { code: "VALIDATION_ERROR", message: "The ticket update cursor is invalid" }
    });
  });
});
