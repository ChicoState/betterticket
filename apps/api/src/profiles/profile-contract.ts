export interface PublicProfile {
  name: string;
  aboutMe: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  avatarUrl: string | null;
}

export interface EditableProfile {
  name: string;
  aboutMe: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  publishEmail: boolean;
  publishPhone: boolean;
  avatarUrl: string | null;
}

export type ProfileInput = Omit<EditableProfile, "avatarUrl">;

export const publicProfileResponseSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "aboutMe", "contactEmail", "contactPhone", "avatarUrl"],
  properties: {
    name: { type: "string" },
    aboutMe: { type: ["string", "null"] },
    contactEmail: { type: ["string", "null"] },
    contactPhone: { type: ["string", "null"] },
    avatarUrl: { type: ["string", "null"] }
  }
} as const;

export const editableProfileResponseSchema = {
  ...publicProfileResponseSchema,
  required: [...publicProfileResponseSchema.required, "publishEmail", "publishPhone"],
  properties: {
    ...publicProfileResponseSchema.properties,
    publishEmail: { type: "boolean" },
    publishPhone: { type: "boolean" }
  }
} as const;

export const profileInputSchema = {
  type: "object",
  additionalProperties: false,
  required: ["name", "aboutMe", "contactEmail", "contactPhone", "publishEmail", "publishPhone"],
  properties: {
    name: { type: "string", minLength: 1, maxLength: 160, pattern: "\\S" },
    aboutMe: { type: ["string", "null"], maxLength: 500 },
    contactEmail: { type: ["string", "null"], maxLength: 254 },
    contactPhone: { type: ["string", "null"], maxLength: 32 },
    publishEmail: { type: "boolean" },
    publishPhone: { type: "boolean" }
  }
} as const;

export const avatarParamsSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id"],
  properties: { id: { type: "string", format: "uuid" } }
} as const;

export function avatarUrl(id: string | null): string | null {
  return id ? `/api/avatars/${id}` : null;
}

export function normalizeProfileInput(input: ProfileInput): ProfileInput {
  return {
    name: input.name.trim(),
    aboutMe: input.aboutMe?.trim() || null,
    contactEmail: input.contactEmail?.trim().toLowerCase() || null,
    contactPhone: input.contactPhone?.trim() || null,
    publishEmail: input.publishEmail,
    publishPhone: input.publishPhone
  };
}

export function isValidProfile(input: ProfileInput): boolean {
  return (
    input.name.length > 0 &&
    input.name.length <= 160 &&
    (input.aboutMe?.length ?? 0) <= 500 &&
    (input.contactEmail === null || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.contactEmail)) &&
    (input.contactPhone === null || /^[+\d][\d ()+.-]{2,31}$/.test(input.contactPhone)) &&
    (!input.publishEmail || input.contactEmail !== null) &&
    (!input.publishPhone || input.contactPhone !== null)
  );
}
