import { afterEach, describe, expect, it, vi } from "vitest";

import { buildApp } from "../app.js";
import type { NotificationRepository } from "../notifications/notification-repository.js";
import type { SettingsRepository } from "../settings/settings-repository.js";
import type { TicketRepository } from "../tickets/ticket-repository.js";
import { sessionCookieName, type AuthenticatedUser } from "./auth-contract.js";
import type { AuthRepository } from "./auth-repository.js";

const sessions: Record<string, AuthenticatedUser> = {
  "technician-session": {
    id: "8d98734d-647b-4ae5-a9a3-59eb30c160a6",
    name: "Terry Technician",
    username: "terry",
    role: "TECHNICIAN"
  },
  "user-session": {
    id: "bb97588e-0e8b-49e1-980b-4b9207121898",
    name: "Uma User",
    username: "uma",
    role: "USER"
  }
};

const technicians = [
  { id: "1e1a0a6f-3a63-4a43-8f9e-3f3f2f8cbb10", name: "Ana Analyst" },
  { id: "8d98734d-647b-4ae5-a9a3-59eb30c160a6", name: "Terry Technician" }
];

function setup() {
  const authRepository: AuthRepository = {
    createSession: vi.fn(),
    deleteSession: vi.fn(),
    createUser: vi.fn(),
    setUserRole: vi.fn(),
    findUserBySession: vi.fn(async (token: string) => sessions[token] ?? null),
    listTechnicians: vi.fn(async () => technicians)
  };
  const app = buildApp({
    authRepository,
    ticketRepository: {} as TicketRepository,
    notificationRepository: {} as NotificationRepository,
    settingsRepository: {} as SettingsRepository,
    logger: false
  });
  return { app, authRepository };
}

describe("GET /api/technicians", () => {
  const apps: Array<ReturnType<typeof buildApp>> = [];

  afterEach(async () => {
    await Promise.all(apps.splice(0).map((app) => app.close()));
  });

  async function request(session?: string) {
    const { app, authRepository } = setup();
    apps.push(app);
    const response = await app.inject({
      method: "GET",
      url: "/api/technicians",
      cookies: session ? { [sessionCookieName]: session } : {}
    });
    return { response, authRepository };
  }

  it("lists technicians by id and name only, without caching", async () => {
    const { response } = await request("technician-session");

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(response.json()).toEqual({ technicians });
  });

  it("strips account fields the repository might return", async () => {
    const { app, authRepository } = setup();
    apps.push(app);
    vi.mocked(authRepository.listTechnicians).mockResolvedValue([
      { ...technicians[0], username: "ana", role: "TECHNICIAN" } as never
    ]);

    const response = await app.inject({
      method: "GET",
      url: "/api/technicians",
      cookies: { [sessionCookieName]: "technician-session" }
    });

    expect(response.json()).toEqual({ technicians: [technicians[0]] });
  });

  it("requires a session", async () => {
    const { response, authRepository } = await request();

    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: "AUTHENTICATION_REQUIRED" } });
    expect(response.headers["cache-control"]).toBe("private, no-store");
    expect(authRepository.listTechnicians).not.toHaveBeenCalled();
  });

  it("rejects an invalid session", async () => {
    const { response, authRepository } = await request("forged-session");

    expect(response.statusCode).toBe(401);
    expect(authRepository.listTechnicians).not.toHaveBeenCalled();
  });

  it("forbids regular users", async () => {
    const { response, authRepository } = await request("user-session");

    expect(response.statusCode).toBe(403);
    expect(response.json()).toMatchObject({ error: { code: "FORBIDDEN" } });
    expect(authRepository.listTechnicians).not.toHaveBeenCalled();
  });
});
