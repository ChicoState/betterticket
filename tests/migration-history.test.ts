import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, it } from "vitest";

interface MigrationJournal {
  entries: Array<{
    idx: number;
    tag: string;
    when: number;
  }>;
}

interface MigrationSnapshot {
  id: string;
  prevId: string;
  tables: Record<string, { columns: Record<string, unknown> }>;
}

const migrationsDirectory = resolve(import.meta.dirname, "../apps/api/drizzle");

describe("released migration history", () => {
  it("keeps journal indices, timestamps, and migration references consistent", () => {
    const { entries } = JSON.parse(
      readFileSync(resolve(migrationsDirectory, "meta/_journal.json"), "utf8")
    ) as MigrationJournal;

    expect(entries.map(({ idx }) => idx)).toEqual(entries.map((_, index) => index));
    expect(new Set(entries.map(({ tag }) => tag)).size).toBe(entries.length);
    for (const [index, entry] of entries.entries()) {
      expect(existsSync(resolve(migrationsDirectory, `${entry.tag}.sql`))).toBe(true);
      if (index > 0) expect(entry.when).toBeGreaterThan(entries[index - 1]!.when);
    }
  });

  it("keeps snapshots linked and includes both merged schemas", () => {
    const { entries } = JSON.parse(
      readFileSync(resolve(migrationsDirectory, "meta/_journal.json"), "utf8")
    ) as MigrationJournal;
    let previousId: string | undefined;
    let latestSnapshot: MigrationSnapshot | undefined;

    for (const [index] of entries.entries()) {
      const filename = `${String(index).padStart(4, "0")}_snapshot.json`;
      const snapshot = JSON.parse(
        readFileSync(resolve(migrationsDirectory, "meta", filename), "utf8")
      ) as MigrationSnapshot;
      if (previousId) expect(snapshot.prevId).toBe(previousId);
      previousId = snapshot.id;
      latestSnapshot = snapshot;
    }

    expect(latestSnapshot?.tables["public.users"]?.columns).toHaveProperty("avatar_object_key");
    expect(latestSnapshot?.tables).toHaveProperty("public.ticket_ai_analyses");
    expect(latestSnapshot?.tables).toHaveProperty("public.ticket_ai_feedback");
  });

  it("keeps the ticket replies migration immutable", () => {
    const journal = JSON.parse(
      readFileSync(resolve(migrationsDirectory, "meta/_journal.json"), "utf8")
    ) as MigrationJournal;
    const migration = readFileSync(resolve(migrationsDirectory, "0002_new_magneto.sql"));

    expect(journal.entries[2]).toMatchObject({
      idx: 2,
      tag: "0002_new_magneto",
      when: 1791497140595
    });
    expect(createHash("sha256").update(migration).digest("hex")).toBe(
      "576f9f39d6df52f443949a9396b2d53be696561b76926294e00e2a9c7bfd94e0"
    );
  });
});
