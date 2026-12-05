"use client";

/** Keeps the layout on screen when a page fails, instead of the bare default error page. */
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg p-8 text-center">
      <h1 className="text-xl font-bold">This page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-muted">Something went wrong loading this page.</p>
      <button type="button" onClick={reset} className="btn btn-sm btn-secondary mt-4">Try again</button>
    </main>
  );
}
