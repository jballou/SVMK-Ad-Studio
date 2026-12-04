import { Suspense } from "react";
import { Logo } from "@/components/ui/logo";
import { oauthConfigured } from "@/lib/google/oauth";
import { ALLOWED_DOMAIN, safeNext } from "@/lib/auth/session";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in · Ad Studio" };

const ERRORS: Record<string, string> = {
  "wrong-account": `That Google account isn't a @${ALLOWED_DOMAIN} account. Choose your work account.`,
  denied: "Sign-in was cancelled.",
  failed: "Google sign-in didn't finish. Try again.",
  "not-configured": "Google sign-in isn't set up for this site yet.",
};

async function Body({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const to = safeNext(next);
  const google = oauthConfigured();
  const dev = !google && process.env.NODE_ENV !== "production";
  return (
    <>
      <p className="mb-6 mt-2 text-sm text-muted">Use your SurveyMonkey Google account.</p>
      {error && <p role="alert" className="mb-4 text-sm text-brand-red-500">{ERRORS[error] ?? ERRORS.failed}</p>}
      {google && (
        <a href={`/api/auth/google/start?next=${encodeURIComponent(to)}`} className="btn btn-md btn-primary w-full">
          <GoogleG /> Sign in with Google
        </a>
      )}
      {dev && <LoginForm next={to} />}
      {!google && !dev && <p className="text-sm text-muted">{ERRORS["not-configured"]}</p>}
    </>
  );
}

function GoogleG() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="size-4">
      <path fill="#fff" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3Z" />
      <path fill="#fff" fillOpacity=".8" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#fff" fillOpacity=".6" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2L6.4 14Z" />
      <path fill="#fff" fillOpacity=".9" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.8-2.8A10 10 0 0 0 3.1 7.4L6.4 10C7.2 7.7 9.4 5.9 12 5.9Z" />
    </svg>
  );
}

export default function Login({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  return (
    <div className="grid min-h-[calc(100vh-16px)] place-items-center p-4">
      <div className="w-full max-w-96 rounded-loose border border-line bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2"><Logo size={32} /><span className="text-sm font-bold text-ink">Ad Studio</span></div>
        <h1 className="text-xl font-bold text-ink">Sign in</h1>
        <Suspense fallback={null}><Body searchParams={searchParams} /></Suspense>
      </div>
    </div>
  );
}
