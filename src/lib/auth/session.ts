// The readable "who is this" hint the browser uses to show a name. Never trusted by the server: the signed session
// cookie (token.ts) is what proves who someone is.
export const USER_COOKIE = "adstudio_user";
export const ALLOWED_DOMAIN = "surveymonkey.com";

export interface SessionUser { name: string; email: string; /** A display hint only. Permissions always come from the database. */ role?: string }

export function validateSignIn(name: string, email: string): { ok: true; user: SessionUser } | { ok: false; error: string } {
  const n = name.trim().replace(/\s+/g, " ");
  const e = email.trim().toLowerCase();
  if (!n) return { ok: false, error: "Enter your name." };
  if (n.length > 60) return { ok: false, error: "That name is too long." };
  if (!/^[^\s@]+@[^\s@]+$/.test(e)) return { ok: false, error: "Enter your work email." };
  if (!e.endsWith(`@${ALLOWED_DOMAIN}`)) return { ok: false, error: `Use your @${ALLOWED_DOMAIN} email.` };
  return { ok: true, user: { name: n, email: e } };
}

/** Next URL-encodes cookie values itself, so this is plain JSON. */
export const encodeSession = (u: SessionUser) => JSON.stringify(u);

export function decodeSession(raw: string | undefined | null): SessionUser | null {
  if (!raw) return null;
  try {
    // The server reads the cookie already decoded; the browser's document.cookie still has it encoded.
    const v = raw.startsWith("{") ? JSON.parse(raw) : JSON.parse(decodeURIComponent(raw));
    return typeof v?.name === "string" && typeof v?.email === "string" ? { name: v.name, email: v.email, role: typeof v.role === "string" ? v.role : undefined } : null;
  } catch { return null; }
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

/** Only ever send people back to a page of this app after sign-in. */
export const safeNext = (n: string | null | undefined) => (n && n.startsWith("/") && !n.startsWith("//") && !n.startsWith("/login") && !n.startsWith("/api/") ? n : "/");
