import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { PublicSolution } from "./ticket-api.js";
import { TicketForm } from "./TicketForm.js";

const ticketResponse = {
  id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
  title: "Laptop will not start",
  description: "The power light flashes once.",
  setup: "Framework Laptop 13, Fedora 42",
  additionalInformation: "Started after an update.",
  status: "OPEN",
  createdAt: "2026-09-28T18:00:00.000Z",
  updatedAt: "2026-09-28T18:00:00.000Z"
};

const printerAnswer = {
  ticketId: "original-printer-ticket",
  title: "Printer offline",
  answer: "Remove the printer from the queue and reconnect it.",
  sameQuestion: true
};

function stubTicketFetch(create: typeof fetch, solutions: PublicSolution[] = []) {
  const search = vi.fn(() => Promise.resolve(Response.json({ solutions })));
  vi.stubGlobal("fetch", (url: string, request?: RequestInit) =>
    url === "/api/tickets/solutions/search" ? search() : create(url, request)
  );
  return search;
}

function fillRequiredFields() {
  fireEvent.change(screen.getByLabelText("Title"), {
    target: { value: "Laptop will not start" }
  });
  fireEvent.change(screen.getByLabelText("What is happening?"), {
    target: { value: "The power light flashes once." }
  });
  fireEvent.change(screen.getByLabelText("Your setup"), {
    target: { value: "Framework Laptop 13, Fedora 42" }
  });
}

describe("TicketForm", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("submits the approved ticket fields and shows confirmation", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(ticketResponse), {
        status: 201,
        headers: { "content-type": "application/json" }
      })
    );
    stubTicketFetch(fetchMock);
    render(<TicketForm />);

    fillRequiredFields();
    fireEvent.change(screen.getByLabelText("Additional information"), {
      target: { value: "Started after an update." }
    });
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));

    expect(await screen.findByText("Your ticket has been created.")).toBeInTheDocument();
    expect(screen.getByText("cc04d84c")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View ticket" })).toHaveAttribute(
      "href",
      "/tickets/cc04d84c-9aee-4d35-8af3-999d861aaed6"
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/tickets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Laptop will not start",
        description: "The power light flashes once.",
        setup: "Framework Laptop 13, Fedora 42",
        priority: "MEDIUM",
        additionalInformation: "Started after an update.",
        visibility: "PUBLIC"
      })
    });
  });

  it.each(["LOW", "MEDIUM", "HIGH"] as const)("submits %s priority", async (priority) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(ticketResponse), { status: 201 }));
    stubTicketFetch(fetchMock);
    render(<TicketForm />);

    fillRequiredFields();
    fireEvent.change(screen.getByLabelText("Priority"), { target: { value: priority } });
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));

    await screen.findByText("Your ticket has been created.");
    expect(JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string)).toMatchObject({ priority });
  });

  it("shows the existing answer before sending a matching ticket and requires an explicit override", async () => {
    const create = vi.fn().mockResolvedValue(Response.json(ticketResponse, { status: 201 }));
    const search = stubTicketFetch(create, [printerAnswer]);
    render(<TicketForm />);
    fillRequiredFields();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Printer is offline!" } });

    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    const review = await screen.findByRole("region", {
      name: "This question already has an answer"
    });
    expect(within(review).getByText(printerAnswer.answer)).toBeVisible();
    expect(within(review).getByRole("link", { name: "View original ticket" })).toHaveAttribute(
      "href",
      "/tickets/original-printer-ticket"
    );
    expect(create).not.toHaveBeenCalled();
    expect(search).toHaveBeenCalled();

    fireEvent.click(within(review).getByRole("button", { name: "Create ticket anyway" }));
    expect(await screen.findByText("Your ticket has been created.")).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
    expect(JSON.parse(create.mock.calls[0]?.[1]?.body as string)).toMatchObject({
      title: "Printer is offline!"
    });
  });

  it("links to the existing ticket when the matching question has no answer", async () => {
    const create = vi.fn();
    stubTicketFetch(create, [{ ...printerAnswer, answer: null }]);
    render(<TicketForm />);
    fillRequiredFields();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Printer is offline" } });

    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    const review = await screen.findByRole("region", {
      name: "This question already has a ticket"
    });
    expect(within(review).getByRole("link", { name: "Printer offline" })).toHaveAttribute(
      "href",
      "/tickets/original-printer-ticket"
    );
    expect(within(review).getByText("No solution yet")).toBeVisible();
    expect(create).not.toHaveBeenCalled();
  });

  it("creates the ticket normally when the answer is only related", async () => {
    const create = vi.fn().mockResolvedValue(Response.json(ticketResponse, { status: 201 }));
    stubTicketFetch(create, [{ ...printerAnswer, sameQuestion: false }]);
    render(<TicketForm />);
    fillRequiredFields();

    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));
    expect(await screen.findByText("Your ticket has been created.")).toBeInTheDocument();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("disables duplicate submission while the request is pending", async () => {
    let resolveRequest: ((response: Response) => void) | undefined;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((resolve) => {
          resolveRequest = resolve;
        })
    );
    stubTicketFetch(fetchMock);
    render(<TicketForm />);

    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));

    const pendingButton = await screen.findByRole("button", {
      name: "Creating ticket…"
    });
    expect(pendingButton).toBeDisabled();
    fireEvent.click(pendingButton);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveRequest?.(
      new Response(JSON.stringify(ticketResponse), {
        status: 201,
        headers: { "content-type": "application/json" }
      })
    );
    await screen.findByText("Your ticket has been created.");
  });

  it("lets a signed-in user choose anonymous posting", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(ticketResponse), {
        status: 201,
        headers: { "content-type": "application/json" }
      })
    );
    stubTicketFetch(fetchMock);
    render(
      <TicketForm
        currentUser={{
          id: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
          name: "Uma User",
          username: "uma",
          role: "USER"
        }}
      />
    );

    fillRequiredFields();
    fireEvent.click(screen.getByLabelText("Post anonymously"));
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));

    await screen.findByText("Your ticket has been created.");
    expect(fetchMock).toHaveBeenCalledWith("/api/tickets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        title: "Laptop will not start",
        description: "The power light flashes once.",
        setup: "Framework Laptop 13, Fedora 42",
        priority: "MEDIUM",
        visibility: "PUBLIC",
        postAnonymously: true
      })
    });
  });

  it("shows an accessible error and keeps the entered values", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: "INTERNAL_ERROR",
              message: "The ticket request could not be completed"
            }
          }),
          { status: 500, headers: { "content-type": "application/json" } }
        )
      )
    );
    render(<TicketForm />);

    fillRequiredFields();
    fireEvent.click(screen.getByRole("button", { name: "Create ticket" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "We couldn't create your ticket. Please try again."
    );
    expect(screen.getByLabelText("Title")).toHaveValue("Laptop will not start");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Create ticket" })).toBeEnabled()
    );
  });
});
