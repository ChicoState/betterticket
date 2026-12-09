import { useState } from "react";

import { ticketPath } from "../tickets/ticket-api.js";
import { AuthorIdentity } from "../profiles/AuthorIdentity.js";
import { formatCreatedAt, formatStatus } from "../tickets/ticket-format.js";
import {
  getTicketUpdateDetails,
  markTicketUpdateRead,
  type TicketUpdateDetails,
  type TicketUpdateSummary
} from "./ticket-update-api.js";

type DetailState =
  | { type: "idle" }
  | { type: "loading" }
  | { type: "loaded"; details: TicketUpdateDetails; readFailed: boolean }
  | { type: "error" };

export function TicketUpdateCard({
  ticket,
  onRead
}: {
  ticket: TicketUpdateSummary;
  onRead: (ticketId: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [detail, setDetail] = useState<DetailState>({ type: "idle" });
  const panelId = `ticket-update-${ticket.ticketId}`;

  async function loadDetails() {
    setDetail({ type: "loading" });
    try {
      const details = await getTicketUpdateDetails(ticket.ticketId);
      setDetail({ type: "loaded", details, readFailed: false });
      if (details.seenThrough) {
        try {
          await markTicketUpdateRead(ticket.ticketId, details.seenThrough);
          onRead(ticket.ticketId);
        } catch {
          setDetail({ type: "loaded", details, readFailed: true });
        }
      }
    } catch {
      setDetail({ type: "error" });
    }
  }

  function toggle() {
    const opening = !isOpen;
    setIsOpen(opening);
    if (opening && (detail.type === "idle" || detail.type === "error")) void loadDetails();
  }

  const updateCount =
    ticket.newSolutionCount + ticket.newCommentCount + (ticket.hasStatusChange ? 1 : 0);

  return (
    <li>
      <article className={`ticket-update-card${updateCount > 0 ? " has-updates" : ""}`}>
        <header className="ticket-update-card-header">
          <div>
            <h3>
              <button
                aria-controls={panelId}
                aria-expanded={isOpen}
                className="ticket-update-toggle"
                type="button"
                onClick={toggle}
              >
                {ticket.title}
                <span aria-hidden="true" className="ticket-update-chevron">
                  {isOpen ? "−" : "+"}
                </span>
              </button>
            </h3>
            <p className="ticket-meta">
              Reference <code>{ticket.ticketId.slice(0, 8)}</code> · Latest activity{" "}
              <time dateTime={ticket.latestActivityAt}>
                {formatCreatedAt(ticket.latestActivityAt)}
              </time>
            </p>
            {ticket.createdByName !== undefined ? (
              <p className="ticket-meta">
                Created by{" "}
                <AuthorIdentity name={ticket.createdByName} profile={ticket.createdByProfile} />
              </p>
            ) : null}
          </div>
          <div className="ticket-update-state">
            <span className="status-badge">{formatStatus(ticket.status)}</span>
            <span className="priority-badge">
              {ticket.priority[0] + ticket.priority.slice(1).toLowerCase()}
            </span>
          </div>
        </header>

        {updateCount > 0 ? (
          <div className="ticket-update-indicators" aria-label={`${updateCount} new updates`}>
            {ticket.newSolutionCount > 0 ? (
              <span>
                {ticket.newSolutionCount} new solution
                {ticket.newSolutionCount === 1 ? "" : "s"}
              </span>
            ) : null}
            {ticket.newCommentCount > 0 ? (
              <span>
                {ticket.newCommentCount} new comment
                {ticket.newCommentCount === 1 ? "" : "s"}
              </span>
            ) : null}
            {ticket.hasStatusChange ? <span>Status changed</span> : null}
          </div>
        ) : (
          <p className="ticket-update-caught-up">No new updates</p>
        )}

        {isOpen ? (
          <div className="ticket-update-details" id={panelId}>
            <TicketUpdateDetailContent detail={detail} retry={loadDetails} />
            <a href={ticketPath(ticket.ticketId)}>Open ticket</a>
          </div>
        ) : null}
      </article>
    </li>
  );
}

function TicketUpdateDetailContent({ detail, retry }: { detail: DetailState; retry: () => void }) {
  if (detail.type === "idle" || detail.type === "loading") {
    return <p role="status">Loading updates…</p>;
  }
  if (detail.type === "error") {
    return (
      <div className="inline-error" role="alert">
        <p>We couldn&apos;t load this ticket&apos;s updates.</p>
        <button className="text-button" type="button" onClick={retry}>
          Try again
        </button>
      </div>
    );
  }

  const { details } = detail;
  const hasUpdates =
    details.solutions.length > 0 || details.statusChange !== null || details.newCommentCount > 0;
  return (
    <>
      {detail.readFailed ? (
        <p className="inline-error" role="alert">
          We couldn&apos;t mark these updates as seen.
        </p>
      ) : null}
      {!hasUpdates ? <p>No new updates since you last checked.</p> : null}
      {details.statusChange ? (
        <section aria-labelledby={`status-update-${details.ticketId}`}>
          <h4 id={`status-update-${details.ticketId}`}>Status update</h4>
          <p>
            {formatStatus(details.statusChange.previousStatus)} →{" "}
            {formatStatus(details.statusChange.newStatus)}
          </p>
        </section>
      ) : null}
      {details.solutions.length > 0 ? (
        <section aria-labelledby={`solutions-update-${details.ticketId}`}>
          <h4 id={`solutions-update-${details.ticketId}`}>New suggested solutions</h4>
          <ol className="ticket-update-solutions">
            {details.solutions.map((solution) => (
              <li key={solution.id}>
                <p>{solution.body}</p>
                <p className="ticket-meta">
                  Suggested by{" "}
                  <AuthorIdentity
                    name={solution.createdByName}
                    profile={solution.createdByProfile}
                  />
                </p>
                <time dateTime={solution.createdAt}>{formatCreatedAt(solution.createdAt)}</time>
              </li>
            ))}
          </ol>
        </section>
      ) : null}
      {details.newCommentCount > 0 ? (
        <section aria-labelledby={`comments-update-${details.ticketId}`}>
          <h4 id={`comments-update-${details.ticketId}`}>Comments</h4>
          <p>
            {details.newCommentCount} new comment{details.newCommentCount === 1 ? " was" : "s were"}{" "}
            added.
          </p>
        </section>
      ) : null}
    </>
  );
}
