import { getDb } from "@/db";
import { currentUser } from "@/lib/auth/access";
import { countUnmatched } from "@/lib/db/unmatched";

/** How many report ads are waiting to be matched by hand (the badge in the sidebar). */
export async function GET() {
  const me = await currentUser();
  const n = me ? await countUnmatched(await getDb()).catch(() => 0) : 0;
  return Response.json({ n }, { headers: { "Cache-Control": "no-store" } });
}
