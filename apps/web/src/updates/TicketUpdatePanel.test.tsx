import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TicketUpdatePanel, ticketUpdatePollIntervalMs } from "./TicketUpdatePanel.js";

const ticketId = "cc04d84c-9aee-4d35-8af3-999d861aaed6";
const summary = {
  ticketId,
  title: "Printer offline",
  status: "IN_PROGRESS",
  priority: "HIGH",
  latestActivityAt: "2026-12-01T19:00:00.000Z",
  newSolutionCount: 1,
  newCommentCount: 2,
  hasStatusChange: true,
  createdByName: "Uma User",
  createdByProfile: {
    name: "Uma User",
    aboutMe: "Printer fan",
    contactEmail: null,
    contactPhone: null,
    avatarUrl: "/api/avatars/uma"
  }
};
const details = {
  ticketId,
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
  newCommentCount: 2,
  seenThrough: "2026-12-01T19:00:00.000Z"
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function stubPanel(options: { markStatus?: number; nextCursor?: string | null } = {}) {
  const fetchMock = vi.fn((url: string, init?: RequestInit) => {
    if (url === `/api/ticket-updates/${ticketId}/read` && init?.method === "POST") {
      return Promise.resolve(new Response(null, { status: options.markStatus ?? 204 }));
    }
    if (url === `/api/ticket-updates/${ticketId}`) return Promise.resolve(json(details));
    if (url.startsWith("/api/ticket-updates?")) {
      return Promise.resolve(json({ tickets: [summary], nextCursor: options.nextCursor ?? null }));
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("TicketUpdatePanel", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("lists active owned tickets with update indicators", async () => {
    stubPanel();
    render(<TicketUpdatePanel />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading your ticket updates");
    expect(
      await screen.findByRole("heading", { level: 2, name: "My ticket updates" })
    ).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: /Printer offline/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText("1 new solution")).toBeInTheDocument();
    expect(screen.getByText("2 new comments")).toBeInTheDocument();
    expect(screen.getByText("Status changed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Uma User" }).querySelector("img")).toHaveAttribute(
      "src",
      "/api/avatars/uma"
    );
  });

  it("shows a resolved ticket returned by the update API", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        Promise.resolve(json({ tickets: [{ ...summary, status: "RESOLVED" }], nextCursor: null }))
      )
    );
    render(<TicketUpdatePanel />);

    expect(await screen.findByRole("button", { name: /Printer offline/ })).toBeInTheDocument();
    expect(screen.getByText("Resolved", { selector: ".status-badge" })).toBeInTheDocument();
  });

  it("expands grouped details and marks only the displayed cutoff read", async () => {
    const fetchMock = stubPanel();
    render(<TicketUpdatePanel />);

    fireEvent.click(await screen.findByRole("button", { name: /Printer offline/ }));

    expect(await screen.findByText("Restart the print spooler.")).toBeInTheDocument();
    expect(screen.getByText(/Suggested by/)).toHaveTextContent("Suggested by Terry Technician");
    expect(screen.getByText("Open → In progress")).toBeInTheDocument();
    expect(screen.getByText("2 new comments were added.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open ticket" })).toHaveAttribute(
      "href",
      `/tickets/${ticketId}`
    );
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(`/api/ticket-updates/${ticketId}/read`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seenThrough: details.seenThrough })
      })
    );
    expect(screen.queryByText("1 new solution")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Printer offline/ })).toHaveAttribute(
      "aria-expanded",
      "true"
    );
  });

  it("keeps indicators and reports a non-blocking read failure", async () => {
    stubPanel({ markStatus: 500 });
    render(<TicketUpdatePanel />);

    fireEvent.click(await screen.findByRole("button", { name: /Printer offline/ }));

    expect(await screen.findByText("Restart the print spooler.")).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't mark these updates as seen."
    );
    expect(screen.getByText("1 new solution")).toBeInTheDocument();
  });

  it("shows empty and retryable error states", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 500 }))
      .mockResolvedValueOnce(json({ tickets: [], nextCursor: null }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketUpdatePanel />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load your ticket updates."
    );
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByText("You don't have any active tickets.")).toBeInTheDocument();
  });

  it("loads another page without replacing the first page", async () => {
    const second = {
      ...summary,
      ticketId: "5d4c1f0e-6f0a-4a57-9d0b-3a0b6a1f2c11",
      title: "Laptop won't boot"
    };
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ tickets: [summary], nextCursor: "next-page" }))
      .mockResolvedValueOnce(json({ tickets: [second], nextCursor: null }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketUpdatePanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Load more tickets" }));

    expect(await screen.findByRole("button", { name: /Laptop won't boot/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Printer offline/ })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith("/api/ticket-updates?limit=20&cursor=next-page");
  });

  it("keeps the current page when loading more fails", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(json({ tickets: [summary], nextCursor: "next-page" }))
      .mockResolvedValueOnce(new Response(null, { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketUpdatePanel />);

    fireEvent.click(await screen.findByRole("button", { name: "Load more tickets" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load more tickets.");
    expect(screen.getByRole("button", { name: /Printer offline/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Load more tickets" })).toBeEnabled();
  });

  it("refreshes on an interval and when the window regains focus", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const fetchMock = stubPanel();
    render(<TicketUpdatePanel />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    await act(() => vi.advanceTimersByTimeAsync(ticketUpdatePollIntervalMs));
    expect(fetchMock).toHaveBeenCalledTimes(2);

    act(() => window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  });
});
