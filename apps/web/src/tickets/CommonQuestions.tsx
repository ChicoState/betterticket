import { useEffect, useState } from "react";

import { searchPublicSolutions, ticketPath, type PublicSolution } from "./ticket-api.js";

type SearchResult = { query: string; solutions: PublicSolution[] | null };

function QuestionResults({ query, related = false }: { query: string; related?: boolean }) {
  const [result, setResult] = useState<SearchResult>();
  const [attempt, setAttempt] = useState(0);
  const normalized = query.trim();

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(
      () => {
        void searchPublicSolutions(normalized, controller.signal).then(
          (solutions) => {
            if (!controller.signal.aborted) setResult({ query: normalized, solutions });
          },
          () => {
            if (!controller.signal.aborted) setResult({ query: normalized, solutions: null });
          }
        );
      },
      normalized ? 300 : 0
    );

    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt, normalized]);

  if (result?.query !== normalized) {
    return (
      <p className="list-message" role="status">
        Looking for questions…
      </p>
    );
  }

  if (!result.solutions) {
    return (
      <div className="list-message" role="status">
        <p>Questions are temporarily unavailable.</p>
        <button
          className="submit-button"
          type="button"
          onClick={() => {
            setResult(undefined);
            setAttempt((current) => current + 1);
          }}
        >
          Try again
        </button>
      </div>
    );
  }

  const solutions = related ? result.solutions.slice(0, 3) : result.solutions;

  if (solutions.length === 0) {
    return (
      <p className="list-message" role="status">
        {normalized ? "No matching questions found." : "No top-voted questions yet."}
      </p>
    );
  }

  return (
    <>
      <p className="common-question-status" role="status">
        {solutions.length} {solutions.length === 1 ? "question" : "questions"} found.
      </p>
      <QuestionList solutions={solutions} expanded={!related} />
    </>
  );
}

export function QuestionList({
  solutions,
  expanded = false
}: {
  solutions: PublicSolution[];
  expanded?: boolean;
}) {
  return (
    <ul className="common-question-list">
      {solutions.map((solution) => (
        <li key={solution.ticketId}>
          {solution.answer === null ? (
            <div className="common-question">
              <a href={ticketPath(solution.ticketId)}>{solution.title}</a>
              <p className="ticket-meta">No solution yet</p>
            </div>
          ) : (
            <details className="common-question" open={expanded}>
              <summary>{solution.title}</summary>
              <p className="ticket-text">{solution.answer}</p>
              <a href={ticketPath(solution.ticketId)}>View original ticket</a>
            </details>
          )}
        </li>
      ))}
    </ul>
  );
}

export function CommonQuestions() {
  const [query, setQuery] = useState("");

  return (
    <main className="tickets-page common-questions-page">
      <section className="tickets-intro" aria-labelledby="page-title">
        <div>
          <h1 id="page-title">Common questions</h1>
          <p>See top-voted questions or search all public questions.</p>
        </div>
        <a className="primary-link" href="/new">
          Create a ticket
        </a>
      </section>

      <div className="field">
        <label htmlFor="solution-search">Search public questions</label>
        <input
          id="solution-search"
          type="search"
          maxLength={160}
          value={query}
          placeholder="For example, Wi-Fi keeps dropping"
          onChange={(event) => setQuery(event.currentTarget.value)}
        />
      </div>

      <QuestionResults query={query} />
    </main>
  );
}

export function RelatedQuestions({ title }: { title: string }) {
  if (title.trim().length < 3) return null;

  return (
    <section className="related-solutions" aria-labelledby="related-solutions-title">
      <h2 id="related-solutions-title">Related questions</h2>
      <QuestionResults query={title} related />
    </section>
  );
}
