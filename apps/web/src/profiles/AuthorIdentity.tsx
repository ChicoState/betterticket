import { useEffect, useId, useRef, useState } from "react";

import type { PublicProfile } from "./profile-api.js";

export function AuthorIdentity({
  name,
  profile
}: {
  name: string | null;
  profile?: PublicProfile | null;
}) {
  const [open, setOpen] = useState(false);
  const cardId = useId();
  const identityRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (!identityRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);
  const label = name ?? "Anonymous";
  const avatar = profile?.avatarUrl ? (
    <img className="author-avatar" src={profile.avatarUrl} alt="" loading="lazy" />
  ) : (
    <span
      className="author-avatar author-avatar-fallback"
      aria-hidden="true"
      data-initial={label === "Anonymous" ? "?" : label.slice(0, 1).toUpperCase()}
    />
  );

  if (!profile) {
    return (
      <span className="author-identity">
        {avatar}
        <span>{label}</span>
      </span>
    );
  }

  return (
    <span
      ref={identityRef}
      className={`author-identity author-identity-interactive${open ? " is-open" : ""}`}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") setOpen(false);
      }}
    >
      <button
        type="button"
        className="author-trigger"
        aria-expanded={open}
        aria-controls={cardId}
        onClick={() => setOpen(true)}
      >
        {avatar}
        <span>{label}</span>
      </button>
      <span className="author-card" id={cardId}>
        <strong>{profile.name}</strong>
        {profile.aboutMe ? <span>{profile.aboutMe}</span> : null}
        {profile.contactEmail ? (
          <a href={`mailto:${profile.contactEmail}`}>{profile.contactEmail}</a>
        ) : null}
        {profile.contactPhone ? (
          <a href={`tel:${profile.contactPhone}`}>{profile.contactPhone}</a>
        ) : null}
        {!profile.aboutMe && !profile.contactEmail && !profile.contactPhone ? (
          <span>No profile details yet.</span>
        ) : null}
      </span>
    </span>
  );
}
