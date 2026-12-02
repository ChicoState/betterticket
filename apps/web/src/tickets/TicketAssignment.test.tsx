import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { AuthenticatedUser } from "../auth/auth-api.js";
import { TicketAssignment } from "./TicketAssignment.js";
import type { Ticket } from "./ticket-api.js";

const ticketId = "cc04d84c-9aee-4d35-8af3-999d861aaed6";
const tara = { id: "1e1a0a6f-3a63-4a43-8f9e-3f3f2f8cbb10", name: "Tara Technician" };
const ana = { id: "8d98734d-647b-4ae5-a9a3-59eb30c160a6", name: "Ana Analyst" };

const technician: AuthenticatedUser = { ...tara, username: "tara", role: "TECHNICIAN" };
const user: AuthenticatedUser = {
  id: "bb97588e-0e8b-49e1-980b-4b9207121898",
  name: "Uma User",
  username: "uma",
  role: "USER"
};

const ticket: Ticket = {
  id: ticketId,
  title: "Laptop will not start",
  description: "The power light flashes once.",
  setup: "Framework Laptop 13, Fedora 42",
  additionalInformation: null,
  status: "OPEN",
  priority: "MEDIUM",
  visibility: "PUBLIC",
  canReply: true,
  assignedTechnicianId: null,
  assignedTechnicianName: null,
  createdByName: null,
  createdAt: "2026-09-28T18:00:00.000Z",
  updatedAt: "2026-09-28T18:00:00.000Z"
};

const assignedToAna: Ticket = {
  ...ticket,
  assignedTechnicianId: ana.id,
  assignedTechnicianName: ana.name
};

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" }
  });
}

/** Serves the technician list and answers assignment requests with `assignmentResponse`. */
function stubFetch(assignmentResponse: () => Response = () => jsonResponse(assignedToAna)) {
  const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>((url) =>
    Promise.resolve(
      url === "/api/technicians" ? jsonResponse({ technicians: [ana, tara] }) : assignmentResponse()
    )
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** The URL, method, and JSON body of each assignment request. */
function assignmentRequests(fetchMock: ReturnType<typeof stubFetch>) {
  return fetchMock.mock.calls
    .filter(([url]) => url.endsWith("/assignment"))
    .map(([url, init]) => ({
      url,
      method: init?.method,
      body: JSON.parse(String(init?.body)) as unknown
    }));
}

describe("TicketAssignment", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    ["a visitor", null],
    ["a regular user", user]
  ])("shows %s who the ticket is assigned to, without controls", (_name, currentUser) => {
    const fetchMock = stubFetch();
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={currentUser} onAssigned={vi.fn()} />
    );

    expect(screen.getByText("Ana Analyst")).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows an unassigned ticket as unassigned", () => {
    render(<TicketAssignment ticket={ticket} currentUser={null} onAssigned={vi.fn()} />);

    expect(screen.getByText("Unassigned")).toBeInTheDocument();
  });

  it("lets a technician pick any IT team member", async () => {
    const fetchMock = stubFetch();
    const onAssigned = vi.fn();
    render(<TicketAssignment ticket={ticket} currentUser={technician} onAssigned={onAssigned} />);

    const select = screen.getByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(Array.from(select.querySelectorAll("option"), (option) => option.textContent)).toEqual([
      "Unassigned",
      "Ana Analyst",
      "Tara Technician (you)"
    ]);
    expect(select).toHaveValue("");

    fireEvent.change(select, { target: { value: ana.id } });

    expect(await screen.findByRole("status")).toHaveTextContent("Assigned to Ana Analyst.");
    expect(onAssigned).toHaveBeenCalledWith(assignedToAna);
    expect(assignmentRequests(fetchMock)).toEqual([
      {
        url: `/api/tickets/${ticketId}/assignment`,
        method: "PATCH",
        body: { assignedTechnicianId: ana.id }
      }
    ]);
  });

  it("unassigns a ticket", async () => {
    const fetchMock = stubFetch(() => jsonResponse(ticket));
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={technician} onAssigned={vi.fn()} />
    );

    const select = screen.getByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue(ana.id);
    fireEvent.change(select, { target: { value: "" } });

    expect(await screen.findByRole("status")).toHaveTextContent("Ticket unassigned.");
    expect(assignmentRequests(fetchMock).map((request) => request.body)).toEqual([
      { assignedTechnicianId: null }
    ]);
  });

  it("assigns the ticket to the current technician with one click", async () => {
    const fetchMock = stubFetch(() =>
      jsonResponse({ ...ticket, assignedTechnicianId: tara.id, assignedTechnicianName: tara.name })
    );
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={technician} onAssigned={vi.fn()} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Assign to me" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Assigned to Tara Technician.");
    expect(assignmentRequests(fetchMock).map((request) => request.body)).toEqual([
      { assignedTechnicianId: tara.id }
    ]);
  });

  it("hides Assign to me when the ticket is already the technician's", () => {
    stubFetch();
    render(
      <TicketAssignment
        ticket={{ ...ticket, assignedTechnicianId: tara.id, assignedTechnicianName: tara.name }}
        currentUser={technician}
        onAssigned={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: "Assign to me" })).not.toBeInTheDocument();
  });

  it("keeps the previous assignee and explains a failed assignment", async () => {
    stubFetch(() =>
      jsonResponse({ error: { code: "INTERNAL_ERROR", message: "The ticket request failed" } }, 500)
    );
    const onAssigned = vi.fn();
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={technician} onAssigned={onAssigned} />
    );

    const select = screen.getByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    fireEvent.change(select, { target: { value: tara.id } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't update the assignment. Please try again."
    );
    expect(onAssigned).not.toHaveBeenCalled();
    expect(select).toHaveValue(ana.id);
  });

  it("reloads the IT team when the chosen person is no longer a technician", async () => {
    const fetchMock = stubFetch(() =>
      jsonResponse({ error: { code: "INVALID_TECHNICIAN", message: "Invalid" } }, 400)
    );
    render(<TicketAssignment ticket={ticket} currentUser={technician} onAssigned={vi.fn()} />);

    const select = screen.getByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    fireEvent.change(select, { target: { value: ana.id } });

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "That person is no longer on the IT team."
    );
    await waitFor(() =>
      expect(fetchMock.mock.calls.filter(([url]) => url === "/api/technicians")).toHaveLength(2)
    );
  });

  it("offers a retry when the IT team cannot be loaded, and still allows Assign to me", async () => {
    let technicianLoads = 0;
    const fetchMock = vi.fn((url: string) => {
      if (url === "/api/technicians") {
        technicianLoads += 1;
        return Promise.resolve(
          technicianLoads === 1
            ? jsonResponse({ error: { code: "INTERNAL_ERROR", message: "Failed" } }, 500)
            : jsonResponse({ technicians: [ana, tara] })
        );
      }
      return Promise.resolve(jsonResponse(assignedToAna));
    });
    vi.stubGlobal("fetch", fetchMock);
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={technician} onAssigned={vi.fn()} />
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("We couldn't load the IT team.");
    expect(screen.getByText("Ana Analyst")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Assign to me" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Try again" }));

    const select = await screen.findByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue(ana.id);
  });

  it("keeps a current assignee who is no longer listed as a technician", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(jsonResponse({ technicians: [tara] })))
    );
    render(
      <TicketAssignment ticket={assignedToAna} currentUser={technician} onAssigned={vi.fn()} />
    );

    const select = screen.getByRole("combobox", { name: "Assigned to" });
    await waitFor(() => expect(select).toBeEnabled());
    expect(select).toHaveValue(ana.id);
    expect(screen.getByRole("option", { name: "Ana Analyst" })).toBeInTheDocument();
  });
});
