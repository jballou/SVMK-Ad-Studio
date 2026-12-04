"use client";

import { useActionState } from "react";
import { signIn } from "./actions";

const control = "h-10 w-full rounded-tight border border-line bg-white px-4 text-sm text-ink placeholder:text-n-500 focus-visible:border-brand";

export function LoginForm({ next }: { next: string }) {
  const [state, action, pending] = useActionState(signIn, null);
  return (
    <form action={action} className="space-y-4" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="space-y-2">
        <label htmlFor="name" className="text-sm font-medium text-ink">Name</label>
        <input id="name" name="name" autoComplete="name" autoFocus required defaultValue={state?.name} placeholder="Your name" className={control} />
      </div>
      <div className="space-y-2">
        <label htmlFor="email" className="text-sm font-medium text-ink">Work email</label>
        <input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} placeholder="you@surveymonkey.com" aria-describedby={state?.error ? "login-error" : undefined} className={control} />
      </div>
      {state?.error && <p id="login-error" role="alert" className="text-sm text-brand-red-500">{state.error}</p>}
      <button type="submit" disabled={pending} className="btn btn-md btn-primary w-full">{pending ? "Signing in…" : "Continue"}</button>
    </form>
  );
}
