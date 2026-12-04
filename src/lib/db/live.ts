import { sql } from "drizzle-orm";
import * as t from "@/db/schema";

/** Ads deleted in Ad Studio keep their rows (and every number ever reported); this hides them from the gallery and reporting. */
export const notDeleted = sql`coalesce(${t.ads.tags}->>'deleted', '') <> 'true'`;
