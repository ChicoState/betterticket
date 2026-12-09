import { sql } from "drizzle-orm";

import { users } from "../database/schema.js";
import type { PublicProfile } from "./profile-contract.js";

export const publicProfileSql = sql<PublicProfile | null>`case when ${users.id} is null then null else json_build_object(
  'name', ${users.name},
  'aboutMe', ${users.aboutMe},
  'contactEmail', case when ${users.publishEmail} then ${users.contactEmail} else null end,
  'contactPhone', case when ${users.publishPhone} then ${users.contactPhone} else null end,
  'avatarUrl', case when ${users.avatarId} is null then null else '/api/avatars/' || ${users.avatarId}::text end
) end`;
