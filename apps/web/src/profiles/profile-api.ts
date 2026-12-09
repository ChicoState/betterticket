export interface PublicProfile {
  name: string;
  aboutMe: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  avatarUrl: string | null;
}

export interface EditableProfile extends PublicProfile {
  publishEmail: boolean;
  publishPhone: boolean;
}

export type ProfileInput = Omit<EditableProfile, "avatarUrl">;

export function isPublicProfile(value: unknown): value is PublicProfile {
  if (typeof value !== "object" || value === null) return false;
  const profile = value as Record<string, unknown>;
  return (
    typeof profile.name === "string" &&
    (typeof profile.aboutMe === "string" || profile.aboutMe === null) &&
    (typeof profile.contactEmail === "string" || profile.contactEmail === null) &&
    (typeof profile.contactPhone === "string" || profile.contactPhone === null) &&
    (typeof profile.avatarUrl === "string" || profile.avatarUrl === null)
  );
}

function isEditableProfile(value: unknown): value is EditableProfile {
  return (
    isPublicProfile(value) &&
    typeof (value as EditableProfile).publishEmail === "boolean" &&
    typeof (value as EditableProfile).publishPhone === "boolean"
  );
}

async function readProfile(response: Response): Promise<EditableProfile> {
  if (!response.ok) throw new Error("We couldn't save your profile. Please try again.");
  const body: unknown = await response.json();
  if (!isEditableProfile(body)) throw new Error("The profile response was invalid.");
  return body;
}

export async function getProfile(): Promise<EditableProfile> {
  return readProfile(await fetch("/api/profile"));
}

export async function saveProfile(input: ProfileInput): Promise<EditableProfile> {
  return readProfile(
    await fetch("/api/profile", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(input)
    })
  );
}

export async function uploadAvatar(file: File): Promise<EditableProfile> {
  const body = new FormData();
  body.append("avatar", file);
  return readProfile(await fetch("/api/profile/avatar", { method: "PUT", body }));
}

export async function removeAvatar(): Promise<EditableProfile> {
  return readProfile(await fetch("/api/profile/avatar", { method: "DELETE" }));
}
