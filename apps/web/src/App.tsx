import { useEffect, useState } from "react";

import { AccountMenu, type AccountSession } from "./auth/AccountMenu.js";
import { AuthGateway } from "./auth/AuthGateway.js";
import { getCurrentUser, logout } from "./auth/auth-api.js";
import { safeReturnPath, signInHref } from "./auth/return-path.js";
import { NotificationPane } from "./notifications/NotificationPane.js";
import { ProfilePage } from "./profiles/ProfilePage.js";
import { SettingsPage } from "./settings/SettingsPage.js";
import { CommonQuestions } from "./tickets/CommonQuestions.js";
import { TicketDetail } from "./tickets/TicketDetail.js";
import { TicketForm } from "./tickets/TicketForm.js";
import { TicketHistory } from "./tickets/TicketHistory.js";
import { TicketList } from "./tickets/TicketList.js";
import { TicketSuggestions } from "./tickets/TicketSuggestions.js";
import { TicketUpdatePanel } from "./updates/TicketUpdatePanel.js";

const newTicketPath = "/new";
const commonQuestionsPath = "/common-questions";
const ticketListPath = "/tickets";
const settingsPath = "/settings";
const historyPath = "/history";
const profilePath = "/profile";

const pageTitles = {
  login: "Welcome",
  list: "Tickets",
  questions: "Common questions",
  new: "Create a ticket",
  ticket: "Ticket details",
  settings: "Settings",
  history: "Ticket history",
  profile: "Edit profile"
};

type Page =
  | { type: "login" }
  | { type: "list" }
  | { type: "questions" }
  | { type: "new" }
  | { type: "settings" }
  | { type: "history" }
  | { type: "profile" }
  | { type: "ticket"; ticketId: string };

function readPage(pathname: string): Page {
  const path = pathname.replace(/\/+$/, "");
  const ticketId = /^\/tickets\/([^/]+)$/.exec(path)?.[1];

  if (ticketId) {
    return { type: "ticket", ticketId: decodeTicketId(ticketId) };
  }

  if (path === ticketListPath) {
    return { type: "list" };
  }

  if (path === commonQuestionsPath) {
    return { type: "questions" };
  }

  if (path === settingsPath) {
    return { type: "settings" };
  }

  if (path === historyPath) {
    return { type: "history" };
  }

  if (path === profilePath) {
    return { type: "profile" };
  }

  return path === newTicketPath ? { type: "new" } : { type: "login" };
}

/** Where the gateway sends a visitor once they are signed in. */
function returnPathAfterSignIn(): string {
  return safeReturnPath(new URLSearchParams(window.location.search).get("next"));
}

function decodeTicketId(ticketId: string): string {
  try {
    return decodeURIComponent(ticketId);
  } catch {
    return ticketId;
  }
}

export function App() {
  const page = readPage(window.location.pathname);
  const [, refreshLocation] = useState(0);
  const [session, setSession] = useState<AccountSession | null>(null);
  const [draftTitle, setDraftTitle] = useState("");
  const isLoginPage = page.type === "login";
  const isNewTicketPage = page.type === "new";

  useEffect(() => {
    let ignore = false;

    async function refreshSession() {
      setSession(null);

      try {
        const user = await getCurrentUser();
        if (!ignore) {
          setSession(user ? { type: "authenticated", user } : { type: "anonymous" });
        }
      } catch {
        // Avoid presenting an anonymous status when the server could not verify the session.
      }
    }

    void refreshSession();
    window.addEventListener("pageshow", refreshSession);
    return () => {
      ignore = true;
      window.removeEventListener("pageshow", refreshSession);
    };
  }, []);

  useEffect(() => {
    document.title = `${pageTitles[page.type]} | BetterTicket`;
  }, [page.type]);

  useEffect(() => {
    if (page.type === "login" && session?.type === "authenticated") {
      window.history.replaceState({}, "", returnPathAfterSignIn());
      refreshLocation((current) => current + 1);
    }
  }, [page.type, session]);

  async function handleLogout() {
    await logout();
    window.location.replace("/");
  }

  return (
    <>
      <header className="site-header">
        <a className="brand" href="/" aria-label="BetterTicket home">
          <span className="brand-mark" aria-hidden="true">
            BT
          </span>
          <span>BetterTicket</span>
        </a>

        {isLoginPage ? null : (
          <div className="header-actions">
            <nav className="site-nav" aria-label="Main">
              <a href={ticketListPath} aria-current={page.type === "list" ? "page" : undefined}>
                Tickets
              </a>
              <a
                href={commonQuestionsPath}
                aria-current={page.type === "questions" ? "page" : undefined}
              >
                Common questions
              </a>
              <a href={newTicketPath} aria-current={isNewTicketPage ? "page" : undefined}>
                New ticket
              </a>
            </nav>
            {session?.type === "authenticated" ? <NotificationPane /> : null}
            {session ? <AccountMenu session={session} onLogout={handleLogout} /> : null}
          </div>
        )}
      </header>

      {page.type === "ticket" ? (
        <main className="tickets-page">
          <a className="back-link" href={ticketListPath}>
            ← All tickets
          </a>

          <TicketDetail
            ticketId={page.ticketId}
            currentUser={session?.type === "authenticated" ? session.user : null}
          />
        </main>
      ) : page.type === "settings" ? (
        <SettingsPage session={session} />
<<<<<<< HEAD
      ) : page.type === "questions" ? (
        <CommonQuestions />
=======
      ) : page.type === "profile" ? (
        <ProfilePage
          session={session}
          onChanged={(profile) =>
            setSession((current) =>
              current?.type === "authenticated"
                ? {
                    type: "authenticated",
                    user: { ...current.user, name: profile.name, avatarUrl: profile.avatarUrl }
                  }
                : current
            )
          }
        />
>>>>>>> origin/main
      ) : page.type === "history" ? (
        <main className="tickets-page">
          <section className="tickets-intro" aria-labelledby="page-title">
            <div>
              <p className="eyebrow">Your account</p>
              <h1 id="page-title">Ticket history</h1>
              <p>Review tickets you have submitted and open one to see its details.</p>
            </div>
          </section>
          <TicketHistory currentUser={session?.type === "authenticated" ? session.user : null} />
        </main>
      ) : isNewTicketPage ? (
        <main className="form-page">
          <section className="form-panel" aria-labelledby="page-title">
            <h1 id="page-title">Create a ticket</h1>
            {session === null ? (
              <p className="list-message" role="status">
                Loading…
              </p>
            ) : session.type === "anonymous" ? (
              <p className="list-message">
                <a href={signInHref(newTicketPath)}>Sign in</a> to create a ticket. You can still{" "}
                <a href={ticketListPath}>browse existing tickets</a> without an account.
              </p>
            ) : (
              <TicketForm onTitleChange={setDraftTitle} />
            )}
          </section>

          {session?.type === "authenticated" ? (
            <div className="form-sidebar">
              <TicketSuggestions title={draftTitle} />
            </div>
          ) : null}
        </main>
      ) : page.type === "list" ? (
        <main className="tickets-page">
          {session?.type === "authenticated" ? <TicketUpdatePanel /> : null}
          <section className="tickets-intro" aria-labelledby="page-title">
            <div>
              <p className="eyebrow">Ticket queue</p>
              <h1 id="page-title">Submitted tickets</h1>
              <p>Every ticket submitted to BetterTicket, newest first.</p>
            </div>
            <a className="primary-link" href={newTicketPath}>
              Create a ticket
            </a>
          </section>

          <TicketList currentUser={session?.type === "authenticated" ? session.user : null} />
        </main>
      ) : (
        <AuthGateway onAuthenticated={() => window.location.assign(returnPathAfterSignIn())} />
      )}

      <footer>
        <p>
          Choose ticket visibility when creating a request. Do not include passwords, access keys,
          or other sensitive information.
        </p>
      </footer>
    </>
  );
}
