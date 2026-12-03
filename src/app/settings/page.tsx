import { Chip } from "@/components/ui/chip";
import type { ChipVariant } from "@/components/ui/chip";
import { Loadable } from "@/components/ui/loadable";
import { Card } from "@/components/ui/primitives";
import { connection } from "next/server";
import { driveConfigured } from "@/lib/import/drive";
import { getDriveConnection, oauthConfigured } from "@/lib/google/oauth";

export const metadata = { title: "Integrations · Ad Studio" };

type Status = "connected" | "pending" | "off";
const INTEGRATIONS: { name: string; blurb: string; status: Status; detail: string; needs?: string[] }[] = [
  { name: "Figma", blurb: "Reads template frames and exports PNGs.", status: "connected", detail: "Connected with a personal access token (read only). Token is stored server-side." },
  { name: "Google Sheets", blurb: "Reads copy decks.", status: "connected", detail: "Service account shared on 6 spreadsheets." },
  { name: "Meta Marketing API", blurb: "Performance for Facebook, Instagram and Threads.", status: "off", detail: "Not connected.", needs: ["A Meta developer app attached to the company Business Manager", "A system user with the ad accounts assigned", "A system-user token with ads_read", "Business verification, if Meta prompts for it"] },
  { name: "LinkedIn Marketing API", blurb: "Performance for LinkedIn campaigns.", status: "pending", detail: "Advertising API access requested; waiting on approval (can take weeks).", needs: ["A developer app linked to the company page", "The Advertising API product approved", "Scopes r_ads and r_ads_reporting", "Account Viewer or Manager role on the ad account"] },
  { name: "Google Ads API", blurb: "Performance for Display campaigns.", status: "off", detail: "Not connected.", needs: ["A developer token from the manager (MCC) account", "An OAuth client in Google Cloud", "Customer IDs and the MCC login-customer-id", "Read-only access"] },
  { name: "Newsletter partners", blurb: "Placement reports.", status: "off", detail: "No API. Upload the partner's CSV on the Scorecards page.", needs: ["Ask each partner for a recurring CSV or email report", "Make sure the ad name appears in the report"] },
];

const BADGE: Record<Status, { v: ChipVariant; label: string }> = { connected: { v: "completed", label: "Connected" }, pending: { v: "pending", label: "Pending approval" }, off: { v: "information", label: "Not connected" } };

async function GoogleDrive({ flag }: { flag?: string }) {
  await connection();
  const person = await getDriveConnection();
  const ready = driveConfigured() || (oauthConfigured() && !!person);
  const msg: Record<string, string> = { connected: "Google Drive connected.", denied: "Google sign-in was cancelled.", failed: "Couldn't connect. Try again.", partial: "Both Drive and Sheets permissions are needed. Tick them and try again.", "wrong-account": "Use your surveymonkey.com account.", "not-configured": "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET aren't set." };
  return (
    <Card title="Google Drive" description="Shows ad creative pictures in the gallery." actions={<Chip variant={ready ? "completed" : "information"} chevron={false} className="!px-2 !py-0 !text-xs">{ready ? "Connected" : "Not connected"}</Chip>}>
      <p className="text-sm text-brand-neutral-750">{driveConfigured() ? "Using the service account." : person ? `Reading Drive as ${person.email} until a service account is set up.` : "Connect your Google account to read Drive until a service account is set up. Only files you can open appear."}</p>
      {flag && msg[flag] && <p className="mt-2 text-sm" role="status">{msg[flag]}</p>}
      {!driveConfigured() && <a href="/api/google/connect" className="btn btn-md btn-secondary mt-4">{person ? "Reconnect Google" : "Connect Google Drive"}</a>}
    </Card>
  );
}

async function GoogleDriveWrap({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return <GoogleDrive flag={(await searchParams).google} />;
}

export default function Integrations({ searchParams }: { searchParams: Promise<{ google?: string }> }) {
  return (
    <div className="space-y-4">
      <Loadable><GoogleDriveWrap searchParams={searchParams} /></Loadable>
      <p className="text-sm text-brand-neutral-650">Until a platform API is approved, upload its CSV export on the Scorecards page; it uses the same schema.</p>
      <ul className="grid gap-4 lg:grid-cols-2">
        {INTEGRATIONS.map((i) => (
          <li key={i.name}>
            <Card title={i.name} description={i.blurb} actions={<Chip variant={BADGE[i.status].v} chevron={false} className="!px-2 !py-0 !text-xs">{BADGE[i.status].label}</Chip>}>
              <p className="text-sm text-brand-neutral-750">{i.detail}</p>
              {i.needs && (
                <details className="mt-4 text-sm">
                  <summary className="cursor-pointer text-xs font-medium text-brand-green-700">What&apos;s needed to connect</summary>
                  <ul className="mt-2 list-disc space-y-0 pl-4 text-brand-neutral-750">{i.needs.map((n) => <li key={n}>{n}</li>)}</ul>
                </details>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
