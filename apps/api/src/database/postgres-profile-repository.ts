import { eq } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";

import { users } from "./schema.js";
import {
  avatarUrl,
  type EditableProfile,
  type ProfileInput
} from "../profiles/profile-contract.js";
import type { ProfileRepository } from "../profiles/profile-repository.js";

function toEditable(row: typeof users.$inferSelect): EditableProfile {
  return {
    name: row.name,
    aboutMe: row.aboutMe,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    publishEmail: row.publishEmail,
    publishPhone: row.publishPhone,
    avatarUrl: avatarUrl(row.avatarId)
  };
}

export class PostgresProfileRepository implements ProfileRepository {
  constructor(private readonly database: NodePgDatabase) {}

  async findOwn(userId: string): Promise<EditableProfile | null> {
    const [row] = await this.database.select().from(users).where(eq(users.id, userId)).limit(1);
    return row ? toEditable(row) : null;
  }

  async updateOwn(userId: string, input: ProfileInput): Promise<EditableProfile | null> {
    const [row] = await this.database
      .update(users)
      .set(input)
      .where(eq(users.id, userId))
      .returning();
    return row ? toEditable(row) : null;
  }

  async findAvatar(id: string): Promise<string | null> {
    const [row] = await this.database
      .select({ objectKey: users.avatarObjectKey })
      .from(users)
      .where(eq(users.avatarId, id))
      .limit(1);
    return row?.objectKey ?? null;
  }

  async replaceAvatar(userId: string, id: string, objectKey: string): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const [previous] = await transaction
        .select({ objectKey: users.avatarObjectKey })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      if (!previous) throw new Error("Profile owner was not found");
      await transaction
        .update(users)
        .set({ avatarId: id, avatarObjectKey: objectKey })
        .where(eq(users.id, userId));
      return previous.objectKey;
    });
  }

  async removeAvatar(userId: string): Promise<string | null> {
    return this.database.transaction(async (transaction) => {
      const [previous] = await transaction
        .select({ objectKey: users.avatarObjectKey })
        .from(users)
        .where(eq(users.id, userId))
        .for("update");
      if (!previous) throw new Error("Profile owner was not found");
      await transaction
        .update(users)
        .set({ avatarId: null, avatarObjectKey: null })
        .where(eq(users.id, userId));
      return previous.objectKey;
    });
  }
}
