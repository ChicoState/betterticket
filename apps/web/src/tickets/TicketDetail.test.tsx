import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TicketDetail } from "./TicketDetail.js";
import type { AuthenticatedUser } from "../auth/auth-api.js";

const ticketId = "cc04d84c-9aee-4d35-8af3-999d861aaed6";

const ticket = {
  id: ticketId,
  title: "Laptop will not start",
  description: "The power light flashes once.",
  setup: "Framework Laptop 13, Fedora 42",
  additionalInformation: "Started after an update.",
  status: "OPEN",
  priority: "HIGH",
  visibility: "PUBLIC",
  canReply: true,
  createdByName: "Uma User",
  createdAt: "2026-09-28T18:00:00.000Z",
  updatedAt: "2026-09-28T18:00:00.000Z"
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

function ticketFetch(ticketBody: unknown) {
  return vi.fn((url: string) => {
    if (url === "/api/technicians") {
      return Promise.resolve(jsonResponse({ technicians: [] }));
    }
    if (url.endsWith("/vote")) {
      return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
    }
    if (url.endsWith("/replies")) {
      return Promise.resolve(jsonResponse({ replies: [] }));
    }
    if (url.endsWith("/attachments")) {
      return Promise.resolve(jsonResponse({ attachments: [] }));
    }
    return Promise.resolve(jsonResponse(ticketBody));
  });
}

const technician: AuthenticatedUser = {
  id: "technician-id",
  name: "Tara Technician",
  username: "tara",
  role: "TECHNICIAN"
};

describe("TicketDetail", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("shows a loading status and then every ticket field", async () => {
    const fetchMock = ticketFetch(ticket);
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading ticket…");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Laptop will not start" })
    ).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}`);
    expect(screen.getByText("Open", { selector: ".status-badge" })).toBeInTheDocument();
    expect(screen.getByText("High", { selector: ".priority-badge" })).toBeInTheDocument();
    expect(screen.getByText("cc04d84c")).toBeInTheDocument();
    expect(screen.getByText("The power light flashes once.")).toBeInTheDocument();
    expect(screen.getByText("Framework Laptop 13, Fedora 42")).toBeInTheDocument();
    expect(screen.getByText("Started after an update.")).toBeInTheDocument();
    expect(screen.getByText(/Created by/)).toHaveTextContent("Created by Uma User");
    expect(document.querySelector("time")).toHaveAttribute("datetime", "2026-09-28T18:00:00.000Z");
  });

  it("shows the ticket's replies and reply form below the ticket", async () => {
    const fetchMock = ticketFetch(ticket);
    vi.stubGlobal("fetch", fetchMock);
    render(
      <TicketDetail
        ticketId={ticketId}
        currentUser={{ id: "user", name: "Uma User", username: "uma", role: "USER" }}
      />
    );

    expect(await screen.findByText("No comments yet.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Replies" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Post reply" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/replies`);
  });

  it("shows image previews and download links for ticket attachments", async () => {
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("/attachments")) {
        return Promise.resolve(
          jsonResponse({
            attachments: [
              {
                id: "18b3475e-d17a-4bb0-8c7b-f287a4d79130",
                fileName: "screen.png",
                contentType: "image/png",
                sizeBytes: 2048,
                createdAt: "2026-11-11T18:00:00.000Z"
              }
            ]
          })
        );
      }
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Attachments" })
    ).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Preview of screen.png" })).toHaveAttribute(
      "src",
      `/api/tickets/${ticketId}/attachments/18b3475e-d17a-4bb0-8c7b-f287a4d79130?preview=true`
    );
    expect(screen.getByRole("link", { name: "Download screen.png" })).toHaveAttribute(
      "href",
      `/api/tickets/${ticketId}/attachments/18b3475e-d17a-4bb0-8c7b-f287a4d79130`
    );
  });

  it("keeps priority visible when the owner closes replies", async () => {
    const ownerTicket = {
      ...ticket,
      replyStatus: "OPEN",
      canManageReplyStatus: true
    };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({ ...ownerTicket, replyStatus: "CLOSED" }));
      }
      return Promise.resolve(jsonResponse(ownerTicket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    fireEvent.click(await screen.findByRole("button", { name: "Close ticket" }));

    expect(await screen.findByRole("button", { name: "Reopen ticket" })).toBeInTheDocument();
    expect(
      screen.getByText("Closed to replies", { selector: ".reply-status-badge" })
    ).toBeInTheDocument();
    expect(screen.getByText("High", { selector: ".priority-badge" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/reply-status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ replyStatus: "CLOSED" })
    });
  });

  it("lets the owner confirm a resolved ticket as completed", async () => {
    const resolvedTicket = {
      ...ticket,
      status: "RESOLVED",
      replyStatus: "OPEN",
      canManageReplyStatus: true
    };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "POST") {
        return Promise.resolve(jsonResponse({ ...resolvedTicket, status: "COMPLETED" }));
      }
      return Promise.resolve(jsonResponse(resolvedTicket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    fireEvent.click(await screen.findByRole("button", { name: "Confirm completed" }));

    expect(await screen.findByText("Completed", { selector: ".status-badge" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm completed" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close ticket" })).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/complete`, {
      method: "POST"
    });
  });

  it("shows an accessible error when completion is rejected", async () => {
    const resolvedTicket = { ...ticket, status: "RESOLVED", canManageReplyStatus: true };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "POST") {
        return Promise.resolve(
          jsonResponse({ error: { code: "INVALID_STATUS_TRANSITION", message: "No" } }, 400)
        );
      }
      return Promise.resolve(jsonResponse(resolvedTicket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    fireEvent.click(await screen.findByRole("button", { name: "Confirm completed" }));

    expect(
      await screen.findByText(/We couldn't confirm this ticket as completed\./)
    ).toHaveAttribute("role", "alert");
  });

  it.each(["OPEN", "IN_PROGRESS", "COMPLETED"])(
    "hides the completion control while the ticket is %s",
    async (status) => {
      vi.stubGlobal(
        "fetch",
        ticketFetch({ ...ticket, status, replyStatus: "OPEN", canManageReplyStatus: true })
      );
      render(<TicketDetail ticketId={ticketId} />);

      expect(await screen.findByRole("button", { name: "Close ticket" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Confirm completed" })).not.toBeInTheDocument();
    }
  );

  it("hides the completion control from viewers who do not own the ticket", async () => {
    vi.stubGlobal("fetch", ticketFetch({ ...ticket, status: "RESOLVED" }));
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    await screen.findByRole("heading", { name: ticket.title });
    expect(screen.queryByRole("button", { name: "Confirm completed" })).not.toBeInTheDocument();
  });

  it("labels a private ticket with the concise visibility badge", async () => {
    vi.stubGlobal("fetch", ticketFetch({ ...ticket, visibility: "PRIVATE" }));
    render(<TicketDetail ticketId={ticketId} />);

    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("Private", { selector: ".visibility-badge" })).toBeInTheDocument();
  });

  it("omits additional information when none was submitted", async () => {
    vi.stubGlobal("fetch", ticketFetch({ ...ticket, additionalInformation: null }));
    render(<TicketDetail ticketId={ticketId} />);

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByText("Additional information")).not.toBeInTheDocument();
  });

  it.each([
    ["OPEN", "Open"],
    ["UNDER_REVIEW", "Under review"],
    ["IN_PROGRESS", "In progress"],
    ["RESOLVED", "Resolved"],
    ["COMPLETED", "Completed"]
  ])("shows %s as the current stage in the progress timeline", async (status, label) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ...ticket, status })));
    render(<TicketDetail ticketId={ticketId} />);

    expect(
      await screen.findByRole("heading", { level: 2, name: "Ticket progress" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(5);
    expect(
      screen.getByText(label, { selector: ".progress-stage-current .progress-stage-label" })
    ).toBeInTheDocument();
  });

  it("shows the next status control only to technicians", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ...ticket })));
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    expect(await screen.findByRole("button", { name: "Move to Under review" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move to Under review" })).toBeEnabled();
  });

  it("does not show status controls to regular users", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ...ticket })));
    render(
      <TicketDetail
        ticketId={ticketId}
        currentUser={{ ...technician, role: "USER", name: "Uma User", username: "uma" }}
      />
    );

    await screen.findByRole("heading", { level: 1 });
    expect(screen.queryByRole("button", { name: /^Move/ })).not.toBeInTheDocument();
  });

  it("shows the current priority editor only to technicians", async () => {
    vi.stubGlobal("fetch", ticketFetch(ticket));
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    const select = await screen.findByRole("combobox", { name: "Ticket priority" });
    expect(select).toHaveValue("HIGH");
    expect(screen.getByRole("button", { name: "Save priority" })).toBeDisabled();
  });

  it.each([
    ["an anonymous visitor", null],
    ["a regular user", { ...technician, role: "USER" as const, name: "Uma User", username: "uma" }]
  ])("keeps priority read-only for %s", async (_viewer, currentUser) => {
    vi.stubGlobal("fetch", ticketFetch(ticket));
    render(<TicketDetail ticketId={ticketId} currentUser={currentUser} />);

    await screen.findByRole("heading", { level: 1 });
    expect(screen.getByText("High", { selector: ".priority-badge" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Ticket priority" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save priority" })).not.toBeInTheDocument();
  });

  it("updates the displayed priority after a technician saves", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) return Promise.resolve(jsonResponse({ replies: [] }));
      if (url.endsWith("/attachments")) return Promise.resolve(jsonResponse({ attachments: [] }));
      if (url === "/api/technicians") return Promise.resolve(jsonResponse({ technicians: [] }));
      if (url.endsWith("/priority") && init?.method === "PATCH") {
        return Promise.resolve(
          jsonResponse({
            ...ticket,
            priority: "LOW",
            updatedAt: "2026-11-18T20:00:00.000Z"
          })
        );
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<TicketDetail ticketId={ticketId} currentUser={technician} />);
    });

    fireEvent.change(await screen.findByRole("combobox", { name: "Ticket priority" }), {
      target: { value: "LOW" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Save priority" }));

    expect(await screen.findByText("Ticket priority updated to Low.")).toHaveAttribute(
      "role",
      "status"
    );
    expect(screen.getByText("Low", { selector: ".priority-badge" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Ticket priority" })).toHaveValue("LOW");
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/priority`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ priority: "LOW" })
    });
  });

  it("disables priority controls while saving and prevents duplicate requests", async () => {
    let resolveUpdate: (response: Response) => void = () => undefined;
    const update = new Promise<Response>((resolve) => {
      resolveUpdate = resolve;
    });
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) return Promise.resolve(jsonResponse({ replies: [] }));
      if (url.endsWith("/attachments")) return Promise.resolve(jsonResponse({ attachments: [] }));
      if (url === "/api/technicians") return Promise.resolve(jsonResponse({ technicians: [] }));
      if (url.endsWith("/priority") && init?.method === "PATCH") return update;
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    // Finish the initial load and mount effects before interacting with the editor.
    await act(async () => {
      render(<TicketDetail ticketId={ticketId} currentUser={technician} />);
    });

    const select = await screen.findByRole("combobox", { name: "Ticket priority" });
    fireEvent.change(select, { target: { value: "LOW" } });
    const save = screen.getByRole("button", { name: "Save priority" });
    expect(select).toHaveValue("LOW");
    expect(save).toBeEnabled();
    fireEvent.click(save);
    fireEvent.click(save);

    expect(screen.getByRole("button", { name: "Saving priority…" })).toBeDisabled();
    expect(select).toBeDisabled();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).endsWith("/priority"))).toHaveLength(
      1
    );

    resolveUpdate(jsonResponse({ ...ticket, priority: "LOW" }));
    expect(await screen.findByText("Ticket priority updated to Low.")).toBeInTheDocument();
  });

  it("preserves the confirmed priority and reports a failed update", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) return Promise.resolve(jsonResponse({ replies: [] }));
      if (url.endsWith("/attachments")) return Promise.resolve(jsonResponse({ attachments: [] }));
      if (url === "/api/technicians") return Promise.resolve(jsonResponse({ technicians: [] }));
      if (url.endsWith("/priority") && init?.method === "PATCH") {
        return Promise.resolve(
          jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Request failed" } }, 500)
        );
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    await act(async () => {
      render(<TicketDetail ticketId={ticketId} currentUser={technician} />);
    });

    fireEvent.change(await screen.findByRole("combobox", { name: "Ticket priority" }), {
      target: { value: "LOW" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Save priority" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't update the ticket priority. Please try again."
    );
    expect(screen.getByText("High", { selector: ".priority-badge" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Ticket priority" })).toHaveValue("HIGH");
    expect(screen.getByRole("button", { name: "Save priority" })).toBeDisabled();
  });

  it.each([
    ["OPEN", null, "Move to Under review"],
    ["UNDER_REVIEW", "Move back to Open", "Move to In progress"],
    ["IN_PROGRESS", "Move back to Under review", "Move to Resolved"],
    ["RESOLVED", "Move back to In progress", null],
    ["COMPLETED", null, null]
  ])("offers technicians the right moves for a %s ticket", async (status, back, forward) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ ...ticket, status })));
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    await screen.findByRole("heading", { level: 1 });
    expect(
      screen.queryAllByRole("button", { name: /^Move/ }).map((button) => button.textContent)
    ).toEqual([back, forward].filter(Boolean));
  });

  it("moves a ticket back one stage", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (url === "/api/technicians") {
        return Promise.resolve(jsonResponse({ technicians: [] }));
      }
      if (init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({ ...ticket, status: "IN_PROGRESS" }));
      }
      return Promise.resolve(jsonResponse({ ...ticket, status: "RESOLVED" }));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    fireEvent.click(await screen.findByRole("button", { name: "Move back to In progress" }));

    expect(await screen.findByText("Ticket status updated to In progress.")).toBeInTheDocument();
    expect(screen.getByText("In progress", { selector: ".status-badge" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move back to Under review" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Move to Resolved" })).toBeEnabled();
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "IN_PROGRESS" })
    });
  });

  it("updates the timeline after a technician advances the ticket", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "PATCH") {
        return Promise.resolve(jsonResponse({ ...ticket, status: "UNDER_REVIEW" }));
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    fireEvent.click(await screen.findByRole("button", { name: "Move to Under review" }));

    expect(await screen.findByText("Ticket status updated to Under review.")).toHaveAttribute(
      "role",
      "status"
    );
    expect(screen.getByText("Under review", { selector: ".status-badge" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move to In progress" })).toBeInTheDocument();
    // The replies panel may fetch after the click, so check the PATCH was sent, not its order.
    expect(fetchMock).toHaveBeenCalledWith(`/api/tickets/${ticketId}/status`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "UNDER_REVIEW" })
    });
  });

  it("shows the resolved status after a technician endorses and resolves", async () => {
    const solution = {
      id: "0b9d7c58-0a55-4d0c-8a44-0d3f5f3f9a01",
      kind: "SOLUTION",
      body: "Reinstall the driver.",
      createdByName: "Uma User",
      createdAt: "2026-10-28T18:30:00.000Z",
      endorsements: [],
      upvotes: 0,
      downvotes: 0,
      userVote: null
    };
    const inProgress = { ...ticket, status: "IN_PROGRESS" };
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (init?.method === "PUT") {
        return Promise.resolve(
          jsonResponse({
            reply: {
              ...solution,
              endorsements: [
                {
                  id: "a1b2c3d4-0000-4000-8000-000000000001",
                  technicianName: "Terry Technician",
                  notes: null,
                  createdAt: "2026-10-28T19:00:00.000Z",
                  updatedAt: "2026-10-28T19:00:00.000Z",
                  isOwn: true
                }
              ]
            },
            ticket: { ...inProgress, status: "RESOLVED" }
          })
        );
      }
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [solution] }));
      }
      return Promise.resolve(jsonResponse(inProgress));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    fireEvent.click(await screen.findByRole("button", { name: "Endorse" }));
    fireEvent.click(screen.getByLabelText("Also mark this ticket resolved"));
    fireEvent.click(screen.getByRole("button", { name: "Endorse solution" }));

    expect(await screen.findByText("Endorsed by IT")).toBeInTheDocument();
    expect(screen.getByText("Resolved", { selector: ".status-badge" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Edit notes" })).toBeInTheDocument();
  });

  it("disables the status control while the update is pending", async () => {
    let resolveUpdate: (response: Response) => void = () => undefined;
    const update = new Promise<Response>((resolve) => {
      resolveUpdate = resolve;
    });
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "PATCH") {
        return update;
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    const button = await screen.findByRole("button", { name: "Move to Under review" });
    fireEvent.click(button);

    expect(screen.getByRole("button", { name: "Updating status…" })).toBeDisabled();
    resolveUpdate(jsonResponse({ ...ticket, status: "UNDER_REVIEW" }));
    expect(await screen.findByText("Ticket status updated to Under review.")).toHaveAttribute(
      "role",
      "status"
    );
  });

  it("shows an accessible error when the status update is rejected", async () => {
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/technicians") {
        return Promise.resolve(jsonResponse({ technicians: [] }));
      }
      if (url.endsWith("/vote"))
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (init?.method === "PATCH") {
        return Promise.resolve(
          jsonResponse(
            {
              error: {
                code: "INVALID_STATUS_TRANSITION",
                message: "The ticket status transition is invalid"
              }
            },
            400
          )
        );
      }
      return Promise.resolve(jsonResponse(ticket));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    fireEvent.click(await screen.findByRole("button", { name: "Move to Under review" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That status update is no longer valid. Refresh the ticket and try again."
    );
    expect(screen.getByRole("button", { name: "Move to Under review" })).toBeEnabled();
  });

  it("shows the assignee and updates the ticket after a technician reassigns it", async () => {
    const ana = { id: "8d98734d-647b-4ae5-a9a3-59eb30c160a6", name: "Ana Analyst" };
    const fetchMock = vi.fn((url: string, init?: RequestInit) =>
      Promise.resolve(
        jsonResponse(
          url === "/api/technicians"
            ? { technicians: [ana] }
            : url.endsWith("/vote")
              ? { upvotes: 0, downvotes: 0, userVote: null }
              : url.endsWith("/replies")
                ? { replies: [] }
                : init?.method === "PATCH"
                  ? {
                      ...ticket,
                      assignedTechnicianId: ana.id,
                      assignedTechnicianName: ana.name,
                      updatedAt: "2026-09-30T10:15:00.000Z"
                    }
                  : { ...ticket, assignedTechnicianId: null, assignedTechnicianName: null }
        )
      )
    );
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} currentUser={technician} />);

    const select = await screen.findByRole("combobox", { name: "Assigned to" });
    await screen.findByRole("option", { name: "Ana Analyst" });
    fireEvent.change(select, { target: { value: ana.id } });

    expect(await screen.findByRole("status")).toHaveTextContent("Assigned to Ana Analyst.");
    expect(select).toHaveValue(ana.id);
    expect(document.querySelectorAll("time")[1]).toHaveAttribute(
      "datetime",
      "2026-09-30T10:15:00.000Z"
    );
  });

  it("shows the last updated timestamp", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(jsonResponse({ ...ticket, updatedAt: "2026-09-30T10:15:00.000Z" }))
    );
    render(<TicketDetail ticketId={ticketId} />);

    expect(await screen.findByText("Last updated")).toBeInTheDocument();
    expect(document.querySelector('time[datetime="2026-09-30T10:15:00.000Z"]')).toBeInTheDocument();
  });

  it.each([404, 400])("shows a not-found message for a %i response", async (status) => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          jsonResponse(
            { error: { code: "NOT_FOUND", message: "The ticket was not found" } },
            status
          )
        )
    );
    render(<TicketDetail ticketId="missing" />);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Ticket not found" })
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post reply" })).not.toBeInTheDocument();
  });

  it("shows an accessible error and retries on request", async () => {
    let ticketCalls = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url.endsWith("/ai-analysis")) {
        return Promise.resolve(
          jsonResponse({
            status: "UNAVAILABLE",
            analysis: null,
            feedback: { helpfulCount: 0, notHelpfulCount: 0, userFeedback: null }
          })
        );
      }
      if (url.endsWith("/vote")) {
        return Promise.resolve(jsonResponse({ upvotes: 0, downvotes: 0, userVote: null }));
      }
      if (url.endsWith("/replies")) {
        return Promise.resolve(jsonResponse({ replies: [] }));
      }
      if (url.endsWith("/attachments")) {
        return Promise.resolve(jsonResponse({ attachments: [] }));
      }
      ticketCalls += 1;
      return Promise.resolve(
        ticketCalls === 1
          ? jsonResponse(
              {
                error: {
                  code: "INTERNAL_ERROR",
                  message: "The ticket request could not be completed"
                }
              },
              500
            )
          : jsonResponse(ticket)
      );
    });
    vi.stubGlobal("fetch", fetchMock);
    render(<TicketDetail ticketId={ticketId} />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't load this ticket. Please try again."
    );

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
      "Laptop will not start"
    );
    expect(await screen.findByText("No comments yet.")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });
});
