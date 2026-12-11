import "server-only";
import { eq } from "drizzle-orm";
import { OAuth2Client } from "google-auth-library";
import { flushDb, getDb } from "@/db";
import * as t from "@/db/schema";

// Placeholder until a service account exists: one person connects their Google account and the app reads Drive as them.
const KEY = "google_drive";
/** Read and write: assets are uploaded into the team's existing folders, which only the full scope can do. */
export const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive";
/** Read and write: new assets are appended to the DAM sheet. */
export const SHEETS_SCOPE = "https://www.googleapis.com/auth/spreadsheets";
export const oauthConfigured = () => !!process.env.GOOGLE_CLIENT_ID && !!process.env.GOOGLE_CLIENT_SECRET;
export const oauthClient = (redirectUri?: string) => new OAuth2Client(process.env.GOOGLE_CLIENT_ID, process.env.GOOGLE_CLIENT_SECRET, redirectUri);

export interface DriveConnection { refreshToken: string; email: string }

export async function getDriveConnection(): Promise<DriveConnection | null> {
  const [row] = await (await getDb()).select().from(t.appSettings).where(eq(t.appSettings.key, KEY));
  const v = row?.value as Partial<DriveConnection> | undefined;
  return v?.refreshToken ? { refreshToken: v.refreshToken, email: v.email ?? "" } : null;
}

export async function saveDriveConnection(c: DriveConnection) {
  await (await getDb()).insert(t.appSettings).values({ key: KEY, value: c }).onConflictDoUpdate({ target: t.appSettings.key, set: { value: c, updatedAt: new Date() } });
  await flushDb(); // the redirect right after sign-in may land on another server, which has to see this
}

export async function oauthDriveClient(): Promise<OAuth2Client | null> {
  const c = oauthConfigured() ? await getDriveConnection() : null;
  if (!c) return null;
  const client = oauthClient();
  client.setCredentials({ refresh_token: c.refreshToken });
  return client;
}
