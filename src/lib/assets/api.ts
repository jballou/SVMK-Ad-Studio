import "server-only";
import { AssetError } from "./validate";
import { Forbidden } from "@/lib/auth/access";
import { driveConfigured, driveServiceEmail } from "@/lib/import/drive";
import { figmaConfigured } from "@/lib/import/figma";
import { storageKind } from "@/lib/storage";
import { kvConfigured } from "@/db/kv-store";
import type { Capabilities } from "./types";

export function jsonError(e: unknown): Response {
  if (e instanceof AssetError) return Response.json({ error: e.message }, { status: e.status });
  if (e instanceof Forbidden) return Response.json({ error: e.message }, { status: 403 });
  console.error(e);
  return Response.json({ error: "Something went wrong. Nothing was saved." }, { status: 500 });
}

export function capabilities(): Capabilities {
  return { storage: storageKind(), drive: driveConfigured(), driveEmail: driveServiceEmail(), figma: figmaConfigured(), persistent: !!process.env.DATABASE_URL || kvConfigured() || !process.env.VERCEL };
}
