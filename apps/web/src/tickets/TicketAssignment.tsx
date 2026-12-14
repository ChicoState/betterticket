import { useEffect, useId, useState } from "react";

import type { AuthenticatedUser } from "../auth/auth-api.js";
import {
  assignTicket,
  listTechnicians,
  TicketAssignmentError,
  type Technician,
  type Ticket
} from "./ticket-api.js";

type TechniciansState =
  { type: "loading" } | { type: "loaded"; technicians: Technician[] } | { type: "error" };

type SaveState =
  | { type: "idle" }
  | { type: "saving" }
  | { type: "success"; message: string }
  | { type: "error"; message: string };

interface TicketAssignmentProps {
  ticket: Ticket;
  currentUser: AuthenticatedUser | null;
  onAssigned: (ticket: Ticket) => void;
}

/** Shows who a ticket is assigned to and lets technicians change it. */
export function TicketAssignment({ ticket, currentUser, onAssigned }: TicketAssignmentProps) {
  const assigneeId = ticket.assignedTechnicianId ?? null;
  const assigneeName = assigneeId ? (ticket.assignedTechnicianName ?? "an IT team member") : null;

  if (currentUser?.role !== "TECHNICIAN") {
    return (
      <p className="ticket-assignment">
        <span className="ticket-assignment-label">Assigned to</span>{" "}
        {assigneeName ? <strong>{assigneeName}</strong> : <span>Unassigned</span>}
      </p>
    );
  }

  return (
    <TechnicianAssignment
      ticketId={ticket.id}
      assigneeId={assigneeId}
      assigneeName={assigneeName}
      currentUser={currentUser}
      onAssigned={onAssigned}
    />
  );
}

interface TechnicianAssignmentProps {
  ticketId: string;
  assigneeId: string | null;
  assigneeName: string | null;
  currentUser: AuthenticatedUser;
  onAssigned: (ticket: Ticket) => void;
}

function TechnicianAssignment({
  ticketId,
  assigneeId,
  assigneeName,
  currentUser,
  onAssigned
}: TechnicianAssignmentProps) {
  const selectId = useId();
  const [technicians, setTechnicians] = useState<TechniciansState>({ type: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [save, setSave] = useState<SaveState>({ type: "idle" });

  useEffect(() => {
    let ignore = false;
    listTechnicians().then(
      (loaded) => {
        if (!ignore) setTechnicians({ type: "loaded", technicians: loaded });
      },
      () => {
        if (!ignore) setTechnicians({ type: "error" });
      }
    );
    return () => {
      ignore = true;
    };
  }, [attempt]);

  function reloadTechnicians() {
    setTechnicians({ type: "loading" });
    setAttempt((current) => current + 1);
  }

  async function assign(technicianId: string | null) {
    setSave({ type: "saving" });
    try {
      const updated = await assignTicket(ticketId, technicianId);
      onAssigned(updated);
      setSave({
        type: "success",
        message: updated.assignedTechnicianId
          ? `Assigned to ${updated.assignedTechnicianName ?? "the selected technician"}.`
          : "Ticket unassigned."
      });
    } catch (error) {
      const code = error instanceof TicketAssignmentError ? error.code : undefined;
      if (code === "INVALID_TECHNICIAN") {
        reloadTechnicians();
      }
      setSave({
        type: "error",
        message:
          code === "INVALID_TECHNICIAN"
            ? "That person is no longer on the IT team. Choose someone else."
            : code === "FORBIDDEN"
              ? "You need technician access to assign tickets."
              : "We couldn't update the assignment. Please try again."
      });
    }
  }

  const isSaving = save.type === "saving";
  // Keep the current assignee selectable even if they are missing from the loaded list, so the
  // select never silently shows the wrong person.
  const options =
    technicians.type === "loaded"
      ? withAssignee(technicians.technicians, assigneeId, assigneeName)
      : [];

  return (
    <div className="ticket-assignment">
      <div className="ticket-assignment-controls">
        {technicians.type === "error" ? (
          <>
            <p className="ticket-assignment-current">
              <span className="ticket-assignment-label">Assigned to</span>{" "}
              {assigneeName ? <strong>{assigneeName}</strong> : <span>Unassigned</span>}
            </p>
            <p className="error-message" role="alert">
              We couldn&apos;t load the IT team.{" "}
              <button className="link-button" type="button" onClick={reloadTechnicians}>
                Try again
              </button>
            </p>
          </>
        ) : (
          <>
            <label className="ticket-assignment-label" htmlFor={selectId}>
              Assigned to
            </label>
            <select
              id={selectId}
              value={assigneeId ?? ""}
              disabled={isSaving || technicians.type === "loading"}
              aria-busy={technicians.type === "loading"}
              onChange={(event) => void assign(event.target.value || null)}
            >
              <option value="">Unassigned</option>
              {technicians.type === "loading" && assigneeId ? (
                <option value={assigneeId}>{assigneeName}</option>
              ) : null}
              {options.map((technician) => (
                <option key={technician.id} value={technician.id}>
                  {technician.id === currentUser.id ? `${technician.name} (you)` : technician.name}
                </option>
              ))}
            </select>
          </>
        )}
        {assigneeId !== currentUser.id ? (
          <button
            className="status-update-button"
            type="button"
            disabled={isSaving}
            onClick={() => void assign(currentUser.id)}
          >
            Assign to me
          </button>
        ) : null}
      </div>
      <div aria-live="polite">
        {save.type === "saving" ? <p className="ticket-meta">Saving assignment…</p> : null}
        {save.type === "success" ? (
          <p className="success-message" role="status">
            {save.message}
          </p>
        ) : null}
      </div>
      {save.type === "error" ? (
        <p className="error-message" role="alert">
          {save.message}
        </p>
      ) : null}
    </div>
  );
}

function withAssignee(
  technicians: Technician[],
  assigneeId: string | null,
  assigneeName: string | null
): Technician[] {
  if (!assigneeId || technicians.some((technician) => technician.id === assigneeId)) {
    return technicians;
  }
  return [...technicians, { id: assigneeId, name: assigneeName ?? "Former IT team member" }];
}
