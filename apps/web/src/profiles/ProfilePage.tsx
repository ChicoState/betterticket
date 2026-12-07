import { useEffect, useState, type FormEvent } from "react";

import type { AccountSession } from "../auth/AccountMenu.js";
import {
  getProfile,
  removeAvatar,
  saveProfile,
  uploadAvatar,
  type EditableProfile
} from "./profile-api.js";

export function ProfilePage({
  session,
  onChanged
}: {
  session: AccountSession | null;
  onChanged: (profile: EditableProfile) => void;
}) {
  const [profile, setProfile] = useState<EditableProfile | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (session?.type !== "authenticated") return;
    let ignore = false;
    getProfile().then(
      (loaded) => {
        if (!ignore) setProfile(loaded);
      },
      () => {
        if (!ignore) setError("We couldn't load your profile. Refresh and try again.");
      }
    );
    return () => {
      ignore = true;
    };
  }, [session?.type]);

  function update(values: Partial<EditableProfile>) {
    setProfile((current) => (current ? { ...current, ...values } : null));
    setMessage(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const saved = await saveProfile({
        name: profile.name,
        aboutMe: profile.aboutMe,
        contactEmail: profile.contactEmail,
        contactPhone: profile.contactPhone,
        publishEmail: profile.publishEmail,
        publishPhone: profile.publishPhone
      });
      setProfile(saved);
      onChanged(saved);
      setMessage("Profile saved.");
    } catch {
      setError("We couldn't save your profile. Check the fields and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function changeAvatar(file: File | undefined) {
    if (!file) return;
    if (
      file.size > 2 * 1024 * 1024 ||
      !["image/png", "image/jpeg", "image/webp"].includes(file.type)
    ) {
      setError("Choose a PNG, JPEG, or WebP image under 2 MiB.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const saved = await uploadAvatar(file);
      setProfile((current) => (current ? { ...current, avatarUrl: saved.avatarUrl } : saved));
      onChanged(saved);
      setMessage("Profile picture updated.");
    } catch {
      setError("We couldn't update your picture. Please try another image.");
    } finally {
      setBusy(false);
    }
  }

  async function deleteAvatar() {
    setBusy(true);
    setError(null);
    try {
      const saved = await removeAvatar();
      setProfile((current) => (current ? { ...current, avatarUrl: null } : saved));
      onChanged(saved);
      setMessage("Profile picture removed.");
    } catch {
      setError("We couldn't remove your picture. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="form-page profile-page">
      <section className="intro" aria-labelledby="page-title">
        <p className="eyebrow">Your account</p>
        <h1 id="page-title">Edit profile</h1>
        <p>Your name, picture, and about me appear with posts credited to you.</p>
      </section>
      <section className="form-panel" aria-label="Profile settings">
        {session === null ? (
          <p role="status">Loading account…</p>
        ) : session.type === "anonymous" ? (
          <p>
            <a href="/">Sign in</a> to edit your profile.
          </p>
        ) : !profile ? (
          <p role={error ? "alert" : "status"}>{error ?? "Loading profile…"}</p>
        ) : (
          <form onSubmit={submit} className="profile-form">
            <div className="profile-photo-row">
              {profile.avatarUrl ? (
                <img className="profile-photo" src={profile.avatarUrl} alt="Your profile" />
              ) : (
                <span className="profile-photo profile-photo-fallback" aria-hidden="true">
                  {profile.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <div>
                <label htmlFor="profile-avatar">Profile picture</label>
                <input
                  id="profile-avatar"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={(event) => {
                    void changeAvatar(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <small>PNG, JPEG, or WebP; up to 2 MiB.</small>
                {profile.avatarUrl ? (
                  <button
                    type="button"
                    className="text-button"
                    disabled={busy}
                    onClick={() => void deleteAvatar()}
                  >
                    Remove picture
                  </button>
                ) : null}
              </div>
            </div>
            <label htmlFor="profile-name">Display name</label>
            <input
              id="profile-name"
              value={profile.name}
              maxLength={160}
              required
              onChange={(event) => update({ name: event.target.value })}
            />
            <label htmlFor="profile-about">About me</label>
            <textarea
              id="profile-about"
              value={profile.aboutMe ?? ""}
              maxLength={500}
              rows={4}
              onChange={(event) => update({ aboutMe: event.target.value || null })}
            />
            <label htmlFor="profile-email">Contact email</label>
            <input
              id="profile-email"
              type="email"
              autoComplete="email"
              maxLength={254}
              value={profile.contactEmail ?? ""}
              onChange={(event) =>
                update({
                  contactEmail: event.target.value || null,
                  ...(!event.target.value ? { publishEmail: false } : {})
                })
              }
            />
            <label className="profile-checkbox">
              <input
                type="checkbox"
                checked={profile.publishEmail}
                disabled={!profile.contactEmail}
                onChange={(event) => update({ publishEmail: event.target.checked })}
              />{" "}
              Show my contact email to everyone
            </label>
            <label htmlFor="profile-phone">Contact phone</label>
            <input
              id="profile-phone"
              type="tel"
              autoComplete="tel"
              maxLength={32}
              value={profile.contactPhone ?? ""}
              onChange={(event) =>
                update({
                  contactPhone: event.target.value || null,
                  ...(!event.target.value ? { publishPhone: false } : {})
                })
              }
            />
            <label className="profile-checkbox">
              <input
                type="checkbox"
                checked={profile.publishPhone}
                disabled={!profile.contactPhone}
                onChange={(event) => update({ publishPhone: event.target.checked })}
              />{" "}
              Show my phone number to everyone
            </label>
            <p className="field-hint">
              Published contact details appear even to people who are not signed in. Your
              notification email stays private and separate.
            </p>
            <button className="submit-button" type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save profile"}
            </button>
            {message ? <p role="status">{message}</p> : null}
            {error ? (
              <p className="error-message" role="alert">
                {error}
              </p>
            ) : null}
          </form>
        )}
      </section>
    </main>
  );
}
