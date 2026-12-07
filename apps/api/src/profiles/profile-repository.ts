import type { EditableProfile, ProfileInput } from "./profile-contract.js";

export interface ProfileRepository {
  findOwn(userId: string): Promise<EditableProfile | null>;
  updateOwn(userId: string, input: ProfileInput): Promise<EditableProfile | null>;
  findAvatar(id: string): Promise<string | null>;
  replaceAvatar(userId: string, id: string, objectKey: string): Promise<string | null>;
  removeAvatar(userId: string): Promise<string | null>;
}
