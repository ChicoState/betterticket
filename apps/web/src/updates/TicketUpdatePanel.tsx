import { useEffect, useState } from "react";

import { TicketUpdateCard } from "./TicketUpdateCard.js";
import { listTicketUpdates, type TicketUpdateSummary } from "./ticket-update-api.js";

export const ticketUpdatePollIntervalMs = 30_000;

type ListState =
  | { type: "loading" }
  | { type: "loaded"; tickets: TicketUpdateSummary[]; nextCursor: string | null }
  | { type: "error" };

export function TicketUpdatePanel() {
  const [list, setList] = useState<ListState>({ type: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [loadMoreFailed, setLoadMoreFailed] = useState(false);

  useEffect(() => {
    let ignore = false;

    async function refresh() {
      try {
        const result = await listTicketUpdates();
        if (!ignore) setList({ type: "loaded", ...result });
      } catch {
        if (!ignore)
          setList((current) => (current.type === "loaded" ? current : { type: "error" }));
      }
    }

    void refresh();
    const interval = window.setInterval(refresh, ticketUpdatePollIntervalMs);
    window.addEventListener("focus", refresh);
    return () => {
      ignore = true;
      window.clearInterval(interval);
      window.removeEventListener("focus", refresh);
    };
  }, [attempt]);

  function retry() {
    setList({ type: "loading" });
    setAttempt((current) => current + 1);
  }

  async function loadMore() {
    if (list.type !== "loaded" || !list.nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    setLoadMoreFailed(false);
    try {
      const next = await listTicketUpdates(list.nextCursor);
      setList((current) =>
        current.type === "loaded"
          ? {
              type: "loaded",
              tickets: [
                ...current.tickets,
                ...next.tickets.filter(
                  (ticket) =>
                    !current.tickets.some((existing) => existing.ticketId === ticket.ticketId)
                )
              ],
              nextCursor: next.nextCursor
            }
          : current
      );
    } catch {
      setLoadMoreFailed(true);
    } finally {
      setIsLoadingMore(false);
    }
  }

  function markSummaryRead(ticketId: string) {
    setList((current) =>
      current.type === "loaded"
        ? {
            ...current,
            tickets: current.tickets.map((ticket) =>
              ticket.ticketId === ticketId
                ? {
                    ...ticket,
                    newSolutionCount: 0,
                    newCommentCount: 0,
                    hasStatusChange: false
                  }
                : ticket
            )
          }
        : current
    );
  }

  return (
    <section className="ticket-updates" aria-labelledby="ticket-updates-title">
      <div className="ticket-updates-heading">
        <div>
          <p className="eyebrow">Your activity</p>
          <h2 id="ticket-updates-title">My ticket updates</h2>
        </div>
        <p>Active requests and what changed since you last checked.</p>
      </div>

      {list.type === "loading" ? (
        <p className="list-message" role="status">
          Loading your ticket updates…
        </p>
      ) : list.type === "error" ? (
        <div className="error-message" role="alert">
          <p>We couldn&apos;t load your ticket updates.</p>
          <button className="submit-button" type="button" onClick={retry}>
            Try again
          </button>
        </div>
      ) : list.tickets.length === 0 ? (
        <p className="ticket-updates-empty">You don&apos;t have any active tickets.</p>
      ) : (
        <>
          <ul className="ticket-update-list">
            {list.tickets.map((ticket) => (
              <TicketUpdateCard key={ticket.ticketId} ticket={ticket} onRead={markSummaryRead} />
            ))}
          </ul>
          {list.nextCursor ? (
            <div className="ticket-updates-pagination">
              {loadMoreFailed ? (
                <p className="inline-error" role="alert">
                  We couldn&apos;t load more tickets.
                </p>
              ) : null}
              <button
                className="ticket-updates-more"
                type="button"
                disabled={isLoadingMore}
                onClick={loadMore}
              >
                {isLoadingMore ? "Loading more…" : "Load more tickets"}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
