import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getTicketUpdateDetails,
  listTicketUpdates,
  markTicketUpdateRead
} from "./ticket-update-api.js";

const summary = {
  ticketId: "cc04d84c-9aee-4d35-8af3-999d861aaed6",
  title: "Printer offline",
  status: "IN_PROGRESS",
  priority: "HIGH",
  latestActivityAt: "2026-12-01T19:00:00.000Z",
  newSolutionCount: 1,
  newCommentCount: 2,
  hasStatusChange: true
};

function jsonResponse(body: unknown) {
  return Promise.resolve(
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" }
    })
  );
}

describe("ticket update API", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("lists a bounded page with an optional cursor", async () => {
    const fetchMock = vi.fn(() => jsonResponse({ tickets: [summary], nextCursor: "next-page" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listTicketUpdates("current-page")).resolves.toEqual({
      tickets: [summary],
      nextCursor: "next-page"
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/ticket-updates?limit=20&cursor=current-page");
  });

  it("loads grouped ticket details", async () => {
    const details = {
      ticketId: summary.ticketId,
      solutions: [
        {
          id: "5d4c1f0e-6f0a-4a57-9d0b-3a0b6a1f2c11",
          body: "Restart the spooler.",
          createdByName: null,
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
    const fetchMock = vi.fn(() => jsonResponse(details));
    vi.stubGlobal("fetch", fetchMock);

    await expect(getTicketUpdateDetails(summary.ticketId)).resolves.toEqual(details);
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6"
    );
  });

  it("posts the displayed cutoff when marking one ticket read", async () => {
    const fetchMock = vi.fn(() => Promise.resolve(new Response(null, { status: 204 })));
    vi.stubGlobal("fetch", fetchMock);

    await markTicketUpdateRead(summary.ticketId, "2026-12-01T19:00:00.000Z");

    expect(fetchMock).toHaveBeenCalledWith(
      "/api/ticket-updates/cc04d84c-9aee-4d35-8af3-999d861aaed6/read",
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seenThrough: "2026-12-01T19:00:00.000Z" })
      }
    );
  });

  it("rejects malformed responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => jsonResponse({ tickets: [{ ...summary, status: "BROKEN" }] }))
    );

    await expect(listTicketUpdates()).rejects.toThrow(
      "Ticket update listing returned an invalid response"
    );
  });

  it("rejects negative update counts", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() =>
        jsonResponse({
          tickets: [{ ...summary, newCommentCount: -1 }],
          nextCursor: null
        })
      )
    );

    await expect(listTicketUpdates()).rejects.toThrow(
      "Ticket update listing returned an invalid response"
    );
  });
});
