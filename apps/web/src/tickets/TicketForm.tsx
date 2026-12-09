import { useEffect, useRef, useState, type FormEvent } from "react";

import type { AuthenticatedUser } from "../auth/auth-api.js";
import { RelatedQuestions, QuestionList } from "./CommonQuestions.js";
import {
  createTicket,
  searchPublicSolutions,
  ticketPath,
  type CreateTicketInput,
  type PublicSolution
} from "./ticket-api.js";

type SubmissionState =
  | { type: "idle" }
  | { type: "checking" }
  | { type: "review"; solutions: PublicSolution[] }
  | { type: "submitting" }
  | { type: "success"; ticketId: string }
  | { type: "error" };

const initialState: SubmissionState = { type: "idle" };

function readFormInput(form: HTMLFormElement): CreateTicketInput {
  const formData = new FormData(form);
  const additionalInformation = String(formData.get("additionalInformation") ?? "").trim();

  return {
    title: String(formData.get("title") ?? "").trim(),
    description: String(formData.get("description") ?? "").trim(),
    setup: String(formData.get("setup") ?? "").trim(),
    priority: String(formData.get("priority") ?? "MEDIUM") as CreateTicketInput["priority"],
    ...(additionalInformation ? { additionalInformation } : {}),
    visibility: String(formData.get("visibility") ?? "PUBLIC") as CreateTicketInput["visibility"],
    ...(formData.get("postAnonymously") === "on" ? { postAnonymously: true } : {})
  };
}

interface TicketFormProps {
  currentUser?: AuthenticatedUser | null;
}

export function TicketForm({ currentUser = null }: TicketFormProps) {
  const [title, setTitle] = useState("");
  const [submission, setSubmission] = useState<SubmissionState>(initialState);

  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const isReviewing = submission.type === "review";
  const hasAnswer =
    isReviewing && submission.solutions.some((solution) => solution.answer !== null);
  const isChecking = submission.type === "checking";
  const isSubmitting = submission.type === "submitting";
  const isBusy = isChecking || isSubmitting;

  useEffect(() => {
    if (isReviewing) reviewHeading.current?.focus();
  }, [isReviewing]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isBusy || isReviewing) return;

    const form = event.currentTarget;
    const input = readFormInput(form);
    setSubmission({ type: "checking" });

    const solutions = await searchPublicSolutions(input.title, AbortSignal.timeout(3_000)).catch(
      () => []
    );
    const matches = solutions.filter((solution) => solution.sameQuestion).slice(0, 3);
    if (matches.length > 0) {
      setSubmission({ type: "review", solutions: matches });
      return;
    }

    await submitTicket(form, input);
  }

  async function submitTicket(form: HTMLFormElement, input: CreateTicketInput) {
    setSubmission({ type: "submitting" });

    try {
      const ticket = await createTicket(input);
      form.reset();
      setTitle("");
      setSubmission({ type: "success", ticketId: ticket.id });
    } catch {
      setSubmission({ type: "error" });
    }
  }

  return (
    <form className="ticket-form" onSubmit={handleSubmit}>
      <fieldset disabled={isBusy}>
        <legend>Issue details</legend>

        <div className="field">
          <label htmlFor="title">Title</label>
          <p className="field-hint" id="title-hint">
            A short summary that helps a technician scan the queue.
          </p>
          <input
            id="title"
            name="title"
            type="text"
            maxLength={160}
            value={title}
            onChange={(event) => {
              setTitle(event.currentTarget.value);
              if (isReviewing) setSubmission(initialState);
            }}
            aria-describedby="title-hint"
            required
          />
        </div>

        {!isBusy && !isReviewing ? <RelatedQuestions title={title} /> : null}

        <div className="field">
          <label htmlFor="priority">Priority</label>
          <p className="field-hint" id="priority-hint">
            Choose the urgency that best describes the impact of this issue.
          </p>
          <select
            id="priority"
            name="priority"
            defaultValue="MEDIUM"
            aria-describedby="priority-hint"
          >
            <option value="LOW">Low</option>
            <option value="MEDIUM">Medium</option>
            <option value="HIGH">High</option>
          </select>
        </div>

        <div className="field">
          <label htmlFor="description">What is happening?</label>
          <p className="field-hint" id="description-hint">
            Include what you expected, what happened, and any messages you saw.
          </p>
          <textarea
            id="description"
            name="description"
            rows={6}
            maxLength={5_000}
            aria-describedby="description-hint"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="setup">Your setup</label>
          <p className="field-hint" id="setup-hint">
            Device, operating system, browser, app version, or other relevant context.
          </p>
          <textarea
            id="setup"
            name="setup"
            rows={4}
            maxLength={3_000}
            aria-describedby="setup-hint"
            required
          />
        </div>

        <div className="field">
          <label htmlFor="additional-information">Additional information</label>
          <p className="field-hint" id="additional-information-hint">
            Optional steps already tried, timing details, or anything else that may help.
          </p>
          <textarea
            id="additional-information"
            name="additionalInformation"
            rows={4}
            maxLength={3_000}
            aria-describedby="additional-information-hint"
          />
        </div>

        {currentUser ? (
          <div className="field checkbox-field">
            <input id="post-anonymously" name="postAnonymously" type="checkbox" />
            <label htmlFor="post-anonymously">Post anonymously</label>
            <p className="field-hint">Your name will not appear on this public ticket.</p>
          </div>
        ) : null}

        <div className="field">
          <label htmlFor="visibility">Ticket visibility</label>
          <p className="field-hint" id="visibility-hint">
            {currentUser
              ? "Choose who can view and reply to this ticket."
              : "Sign in to choose a restricted visibility. Anonymous visitors can create public tickets only."}
          </p>
          <select
            id="visibility"
            name="visibility"
            aria-describedby="visibility-hint"
            defaultValue="PUBLIC"
          >
            <option value="PUBLIC">Public (Everyone)</option>
            <option value="AUTHENTICATED" disabled={!currentUser}>
              Logged-in Users Only
            </option>
            <option value="PRIVATE" disabled={!currentUser}>
              Private (You and IT Only)
            </option>
          </select>
          <ul className="field-hint visibility-help">
            <li>Public: everyone can view and reply, including anonymous visitors.</li>
            <li>Logged-in Users Only: signed-in users can view and reply.</li>
            <li>Private: only you and IT technicians can view and reply.</li>
          </ul>
        </div>

        {submission.type === "review" ? (
          <section className="related-solutions" aria-labelledby="existing-answer-title">
            <h2 id="existing-answer-title" ref={reviewHeading} tabIndex={-1}>
              {hasAnswer
                ? "This question already has an answer"
                : "This question already has a ticket"}
            </h2>
            <p>
              {hasAnswer
                ? "Try the existing solution first. If you still need help, you can create a ticket."
                : "View the existing ticket for updates before creating another one."}
            </p>
            <QuestionList solutions={submission.solutions} expanded />
            <button
              className="submit-button"
              type="button"
              onClick={(event) => {
                const form = event.currentTarget.form;
                if (form?.reportValidity()) void submitTicket(form, readFormInput(form));
              }}
            >
              Create ticket anyway
            </button>
          </section>
        ) : (
          <button className="submit-button" type="submit">
            {isSubmitting ? "Creating ticket…" : "Create ticket"}
          </button>
        )}
        {isChecking ? <p role="status">Checking for an existing ticket…</p> : null}
      </fieldset>

      <div className="submission-message" aria-live="polite">
        {submission.type === "success" ? (
          <div className="success-message">
            <strong>Your ticket has been created.</strong>
            <span>
              Reference <code>{submission.ticketId.slice(0, 8)}</code> ·{" "}
              <a href={ticketPath(submission.ticketId)}>View ticket</a>
            </span>
          </div>
        ) : null}
      </div>

      {submission.type === "error" ? (
        <p className="error-message" role="alert">
          We couldn&apos;t create your ticket. Please try again.
        </p>
      ) : null}
    </form>
  );
}
