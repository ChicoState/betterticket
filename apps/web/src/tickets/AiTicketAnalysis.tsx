import { useEffect, useState } from "react";

import type { AuthenticatedUser } from "../auth/auth-api.js";
import { getAiAnalysis, submitAiFeedback, type AiAnalysisResponse } from "./ticket-api.js";

interface AiTicketAnalysisProps {
  ticketId: string;
  currentUser?: AuthenticatedUser | null;
}

export function AiTicketAnalysis({ ticketId, currentUser = null }: AiTicketAnalysisProps) {
  const [load, setLoad] = useState<"loading" | "loaded" | "unavailable">("loading");
  const [response, setResponse] = useState<AiAnalysisResponse | null>(null);
  const [feedbackState, setFeedbackState] = useState<"idle" | "saving" | "error">("idle");

  useEffect(() => {
    let ignore = false;
    setLoad("loading");
    void getAiAnalysis(ticketId).then(
      (result) => {
        if (!ignore) {
          setResponse(result);
          setLoad(result.status === "AVAILABLE" && result.analysis ? "loaded" : "unavailable");
        }
      },
      () => {
        if (!ignore) setLoad("unavailable");
      }
    );
    return () => {
      ignore = true;
    };
  }, [ticketId]);

  async function giveFeedback(helped: boolean) {
    setFeedbackState("saving");
    try {
      setResponse(await submitAiFeedback(ticketId, helped));
      setFeedbackState("idle");
    } catch {
      setFeedbackState("error");
    }
  }

  if (load === "loading") {
    return <p className="ai-analysis-panel list-message">Preparing support suggestions…</p>;
  }

  if (load === "unavailable" || !response?.analysis) {
    return (
      <section className="ai-analysis-panel" aria-labelledby="ai-analysis-title">
        <p className="eyebrow">AI support guide</p>
        <h2 id="ai-analysis-title">Suggestions unavailable</h2>
        <p>
          Automated suggestions are not available for this ticket right now. The original ticket and
          technician support remain available.
        </p>
      </section>
    );
  }

  const { analysis, feedback } = response;
  return (
    <section className="ai-analysis-panel" aria-labelledby="ai-analysis-title">
      <div className="ai-analysis-heading">
        <div>
          <p className="eyebrow">AI support guide</p>
          <h2 id="ai-analysis-title">A starting point before technician review</h2>
        </div>
        <span className="ai-analysis-badge">Advisory</span>
      </div>
      <p className="ai-analysis-disclaimer">
        This guide is based on the submitted details and may be wrong. It does not resolve or close
        the ticket.
      </p>
      <dl className="ai-analysis-facts">
        <dt>Summary of reported facts</dt>
        <dd>{analysis.summary}</dd>
        <dt>Likely category</dt>
        <dd>{analysis.category}</dd>
        <dt>Why technician help may be needed</dt>
        <dd>{analysis.technicianAssistanceReason}</dd>
      </dl>
      <div className="ai-analysis-columns">
        <AnalysisList title="Possible causes" items={analysis.possibleCauses} />
        <AnalysisList title="Try these steps" items={analysis.troubleshootingSteps} ordered />
        <AnalysisList title="Possible solutions" items={analysis.possibleSolutions} />
      </div>
      {currentUser ? (
        <div className="ai-feedback" aria-live="polite">
          <strong>Did these suggestions help?</strong>
          <button
            className="secondary-button"
            type="button"
            disabled={feedbackState === "saving"}
            aria-pressed={feedback.userFeedback === true}
            onClick={() => void giveFeedback(true)}
          >
            Yes
          </button>
          <button
            className="secondary-button"
            type="button"
            disabled={feedbackState === "saving"}
            aria-pressed={feedback.userFeedback === false}
            onClick={() => void giveFeedback(false)}
          >
            Not yet
          </button>
          {feedbackState === "error" ? (
            <span role="alert">Couldn&apos;t save feedback.</span>
          ) : null}
        </div>
      ) : null}
      {currentUser?.role === "TECHNICIAN" ? (
        <p className="ai-feedback-summary">
          User feedback: {feedback.helpfulCount} found it helpful · {feedback.notHelpfulCount} still
          need help
        </p>
      ) : null}
    </section>
  );
}

function AnalysisList({
  title,
  items,
  ordered = false
}: {
  title: string;
  items: string[];
  ordered?: boolean;
}) {
  const List = ordered ? "ol" : "ul";
  return (
    <div>
      <h3>{title}</h3>
      <List>
        {items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </List>
    </div>
  );
}
