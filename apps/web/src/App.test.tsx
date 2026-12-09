import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "./App.js";

function stubSignedInFetch() {
  vi.stubGlobal(
    "fetch",
    vi.fn((path: string) =>
      Promise.resolve(
        path === "/api/sessions/current"
          ? new Response(
              JSON.stringify({
                id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                name: "Uma User",
                username: "uma",
                role: "USER"
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            )
          : new Response(JSON.stringify({ tickets: [] }), {
              status: 200,
              headers: { "content-type": "application/json" }
            })
      )
    )
  );
}

describe("App", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          path === "/api/sessions/current"
            ? new Response(null, { status: 401 })
            : new Response(JSON.stringify({ tickets: [] }), {
                status: 200,
                headers: { "content-type": "application/json" }
              })
        )
      )
    );
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    window.history.pushState({}, "", "/");
  });

  it("shows the account gateway on the homepage", () => {
    render(<App />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Get help your way." })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse tickets without signing in" })).toHaveAttribute(
      "href",
      "/tickets"
    );
    expect(screen.queryByRole("link", { name: "Tickets" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "New ticket" })).not.toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/sessions/current");
  });

  it("sends an already signed-in visitor from the gateway to the ticket list", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          path === "/api/sessions/current"
            ? new Response(
                JSON.stringify({
                  id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                  name: "Uma User",
                  username: "uma",
                  role: "USER"
                }),
                { status: 200, headers: { "content-type": "application/json" } }
              )
            : new Response(JSON.stringify({ tickets: [] }), {
                status: 200,
                headers: { "content-type": "application/json" }
              })
        )
      )
    );
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Submitted tickets" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/tickets");
  });

  it("returns a signed-in visitor from the gateway to the requested page", async () => {
    stubSignedInFetch();
    window.history.pushState({}, "", "/?next=%2Fnew");
    render(<App />);

    expect(await screen.findByRole("button", { name: "Create ticket" })).toBeInTheDocument();
    expect(window.location.pathname).toBe("/new");
  });

  it("ignores a return page on another site", async () => {
    stubSignedInFetch();
    window.history.pushState({}, "", "/?next=%2F%2Fevil.example");
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Submitted tickets" })
    ).toBeInTheDocument();
    expect(window.location.pathname).toBe("/tickets");
  });

  it("shows notifications only to signed-in visitors", async () => {
    window.history.pushState({}, "", "/tickets");
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              path === "/api/sessions/current"
                ? {
                    id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                    name: "Uma User",
                    username: "uma",
                    role: "USER"
                  }
                : path === "/api/notifications"
                  ? { notifications: [], unreadCount: 2 }
                  : path === "/api/ticket-updates?limit=20"
                    ? { tickets: [], nextCursor: null }
                    : { tickets: [] }
            ),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      )
    );
    render(<App />);

    expect(
      await screen.findByRole("button", { name: "Notifications: 2 unread" })
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/notifications");
    expect(
      await screen.findByRole("heading", { level: 2, name: "My ticket updates" })
    ).toBeInTheDocument();
    const updateHeading = screen.getByRole("heading", { level: 2, name: "My ticket updates" });
    const queueHeading = screen.getByRole("heading", { level: 1, name: "Submitted tickets" });
    expect(
      updateHeading.compareDocumentPosition(queueHeading) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("does not show notifications to anonymous visitors", async () => {
    window.history.pushState({}, "", "/tickets");
    render(<App />);

    expect(await screen.findByRole("button", { name: "Account: Anonymous" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Notifications/ })).not.toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalledWith("/api/notifications");
    expect(fetch).not.toHaveBeenCalledWith("/api/ticket-updates?limit=20");
  });

  it("shows notification settings to signed-in visitors at /settings", async () => {
    window.history.pushState({}, "", "/settings");
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              path === "/api/sessions/current"
                ? {
                    id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                    name: "Uma User",
                    username: "uma",
                    role: "USER"
                  }
                : path === "/api/settings/notifications"
                  ? { email: "uma@example.com", emailEnabled: true, emailStatuses: ["RESOLVED"] }
                  : { notifications: [], unreadCount: 0 }
            ),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      )
    );
    render(<App />);

    expect(screen.getByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(await screen.findByLabelText("Email address")).toHaveValue("uma@example.com");
    expect(document.title).toBe("Settings | BetterTicket");
  });

  it("asks anonymous visitors to sign in at /settings", async () => {
    window.history.pushState({}, "", "/settings");
    render(<App />);

    expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/");
    expect(fetch).not.toHaveBeenCalledWith("/api/settings/notifications");
  });

  it("shows the submitted tickets at /tickets", async () => {
    window.history.pushState({}, "", "/tickets");
    render(<App />);

    expect(
      screen.getByRole("heading", { level: 1, name: "Submitted tickets" })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tickets" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "New ticket" })).toHaveAttribute("href", "/new");
    expect(await screen.findByText("No tickets have been submitted yet.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/tickets");
  });

  it("shows the signed-in user's ticket history at /history", async () => {
    window.history.pushState({}, "", "/history");
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) =>
        Promise.resolve(
          new Response(
            JSON.stringify(
              path === "/api/sessions/current"
                ? {
                    id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                    name: "Uma User",
                    username: "uma",
                    role: "USER"
                  }
                : { tickets: [] }
            ),
            { status: 200, headers: { "content-type": "application/json" } }
          )
        )
      )
    );

    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ticket history" })
    ).toBeInTheDocument();
    expect(await screen.findByText("You haven't submitted any tickets yet.")).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/tickets/history");
  });

  it("asks signed-out visitors to sign in before creating a ticket", async () => {
    window.history.pushState({}, "", "/new");
    render(<App />);

    expect(await screen.findByRole("link", { name: "Sign in" })).toHaveAttribute(
      "href",
      "/?next=%2Fnew"
    );
    expect(screen.getByRole("link", { name: "browse existing tickets" })).toHaveAttribute(
      "href",
      "/tickets"
    );
    expect(screen.queryByRole("button", { name: "Create ticket" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Already solved?" })).not.toBeInTheDocument();
  });

  it("shows the ticket form at /new", async () => {
    stubSignedInFetch();
    window.history.pushState({}, "", "/new");
    render(<App />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading…");
    expect(await screen.findByRole("button", { name: "Create ticket" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New ticket" })).toHaveAttribute(
      "aria-current",
      "page"
    );
    expect(screen.getByRole("link", { name: "Tickets" })).toHaveAttribute("href", "/tickets");
    expect(fetch).toHaveBeenCalledWith("/api/sessions/current");
  });

  it("shows answers immediately and links to the original ticket", async () => {
    window.history.pushState({}, "", "/common-questions");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, request?: RequestInit) => {
        if (url === "/api/sessions/current")
          return Promise.resolve(new Response(null, { status: 401 }));
        const { query } = JSON.parse(String(request?.body)) as { query: string };
        return Promise.resolve(
          Response.json({
            solutions:
              query === "printer"
                ? []
                : [
                    {
                      ticketId: "wifi-ticket",
                      title: "Wi-Fi drops",
                      answer: "Reconnect to the network.",
                      sameQuestion: false
                    }
                  ]
          })
        );
      })
    );
    render(<App />);

    expect(screen.getByRole("heading", { level: 1, name: "Common questions" })).toBeInTheDocument();
    expect(await screen.findByText("Reconnect to the network.")).toBeVisible();
    expect(screen.getByRole("link", { name: "View original ticket" })).toHaveAttribute(
      "href",
      "/tickets/wifi-ticket"
    );

    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "printer" } });
    expect(screen.queryByText("Wi-Fi drops")).not.toBeInTheDocument();
    expect(await screen.findByText("No matching questions found.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create a ticket" })).toHaveAttribute("href", "/new");
  });

  it("lists and links to public questions when no solutions have been posted", async () => {
    window.history.pushState({}, "", "/common-questions");
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url === "/api/sessions/current"
            ? new Response(null, { status: 401 })
            : Response.json({
                solutions: [
                  {
                    ticketId: "printer-ticket",
                    title: "Printer offline",
                    answer: null,
                    sameQuestion: false
                  }
                ]
              })
        )
      )
    );
    render(<App />);

    expect(await screen.findByRole("link", { name: "Printer offline" })).toHaveAttribute(
      "href",
      "/tickets/printer-ticket"
    );
    expect(screen.getByText("No solution yet")).toBeVisible();
  });

  it("suggests answers from the draft title without blocking submission", async () => {
    window.history.pushState({}, "", "/new");
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        url === "/api/sessions/current"
          ? // ? new Response(null, { status: 401 })
            new Response(
              JSON.stringify({
                id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                name: "Uma User",
                username: "uma",
                role: "USER"
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            )
          : Response.json({
              solutions: [
                {
                  ticketId: "wifi-ticket",
                  title: "Wi-Fi drops",
                  answer: "Reconnect to the network.",
                  sameQuestion: false
                }
              ]
            })
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<App />);

    fireEvent.change(await screen.findByLabelText("Title"), {
      target: { value: "  Wi-Fi keeps dropping  " }
    });
    expect(await screen.findByText("Wi-Fi drops")).toBeVisible();
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/tickets/solutions/search",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ query: "Wi-Fi keeps dropping" })
      })
    );
    expect(screen.getByRole("button", { name: "Create ticket" })).toBeEnabled();
  });

  it("suggests similar tickets beside the form as the title is typed", async () => {
    stubSignedInFetch();
    window.history.pushState({}, "", "/new");
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Already solved?" })
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Printer offline" } });

    await waitFor(() =>
      expect(fetch).toHaveBeenCalledWith("/api/tickets?q=Printer+offline&match=any&limit=5")
    );
    expect(await screen.findByText("No similar tickets found.")).toBeInTheDocument();
  });

  it("shows a single ticket at /tickets/:id to signed-out visitors", async () => {
    const ticket = {
      id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42",
      additionalInformation: null,
      status: "OPEN",
      priority: "MEDIUM",
      visibility: "PUBLIC",
      canReply: true,
      createdByName: null,
      createdAt: "2026-09-28T18:00:00.000Z",
      updatedAt: "2026-09-28T18:00:00.000Z"
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) =>
        Promise.resolve(
          url === "/api/sessions/current"
            ? new Response(null, { status: 401 })
            : new Response(JSON.stringify(url.endsWith("/replies") ? { replies: [] } : ticket), {
                status: 200,
                headers: { "content-type": "application/json" }
              })
        )
      )
    );
    window.history.pushState({}, "", "/tickets/cc04d84c-9aee-4d35-8af3-999d861aaed6");
    render(<App />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Laptop will not start" })
    ).toBeInTheDocument();
    expect(fetch).toHaveBeenCalledWith("/api/tickets/cc04d84c-9aee-4d35-8af3-999d861aaed6");
    expect(screen.getByRole("link", { name: "← All tickets" })).toHaveAttribute("href", "/tickets");
    expect(await screen.findByText(/to reply to this ticket/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post reply" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Tickets" })).not.toHaveAttribute("aria-current");
  });

  it("passes technician access to ticket status controls", async () => {
    const ticket = {
      id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
      title: "Laptop will not start",
      description: "The power light flashes once.",
      setup: "Framework Laptop 13, Fedora 42",
      additionalInformation: null,
      status: "OPEN",
      priority: "MEDIUM",
      visibility: "PUBLIC",
      canReply: true,
      createdByName: null,
      createdAt: "2026-09-28T18:00:00.000Z",
      updatedAt: "2026-09-28T18:00:00.000Z"
    };
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        if (url === "/api/sessions/current") {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                id: "technician-id",
                name: "Tara Technician",
                username: "tara",
                role: "TECHNICIAN"
              }),
              { status: 200, headers: { "content-type": "application/json" } }
            )
          );
        }

        return Promise.resolve(
          new Response(JSON.stringify(url.endsWith("/replies") ? { replies: [] } : ticket), {
            status: 200,
            headers: { "content-type": "application/json" }
          })
        );
      })
    );
    window.history.pushState({}, "", "/tickets/cc04d84c-9aee-4d35-8af3-999d861aaed6");
    render(<App />);

    expect(await screen.findByRole("button", { name: "Move to Under review" })).toBeInTheDocument();
  });

  it("shows the signed-in account menu and revalidates it after history restoration", async () => {
    let sessionChecks = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn((path: string) => {
        if (path === "/api/sessions/current") {
          sessionChecks += 1;
          return Promise.resolve(
            sessionChecks === 1
              ? new Response(
                  JSON.stringify({
                    id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
                    name: "Uma User",
                    username: "uma",
                    role: "USER"
                  }),
                  { status: 200, headers: { "content-type": "application/json" } }
                )
              : new Response(null, { status: 401 })
          );
        }

        return Promise.resolve(
          new Response(JSON.stringify({ tickets: [] }), {
            status: 200,
            headers: { "content-type": "application/json" }
          })
        );
      })
    );
    window.history.pushState({}, "", "/tickets");
    render(<App />);

    expect(
      await screen.findByRole("button", { name: "Account: Signed in as Uma User" })
    ).toBeInTheDocument();

    window.dispatchEvent(new Event("pageshow"));

    expect(await screen.findByRole("button", { name: "Account: Anonymous" })).toBeInTheDocument();
  });
});
