import { Suspense } from "react";
import { Logo } from "@/components/ui/logo";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Sign in · Ad Studio" };

async function Form({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return <LoginForm next={(await searchParams).next ?? "/"} />;
}

export default function Login({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  return (
    <div className="grid min-h-[calc(100vh-16px)] place-items-center p-4">
      <div className="w-full max-w-96 rounded-loose border border-line bg-white p-8 shadow-sm">
        <div className="mb-6 flex items-center gap-2"><Logo size={32} /><span className="text-sm font-bold text-ink">Ad Studio</span></div>
        <h1 className="text-xl font-bold text-ink">Sign in</h1>
        <p className="mb-6 mt-2 text-sm text-muted">Use your SurveyMonkey email.</p>
        <Suspense fallback={null}><Form searchParams={searchParams} /></Suspense>
      </div>
    </div>
  );
}
