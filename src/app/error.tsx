"use client";

/** Keeps the layout (and its "we've moved" banner) on screen when a page fails, instead of the bare default error page. */
export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="mx-auto max-w-lg p-8 text-center">
      <h1 className="text-xl font-bold">This page couldn&apos;t load</h1>
      <p className="mt-2 text-sm text-muted">Ad Studio has moved to <a className="underline" href="https://svmk-ad-studio-ashy.vercel.app">svmk-ad-studio-ashy.vercel.app</a>.</p>
      <button type="button" onClick={reset} className="btn btn-sm btn-secondary mt-4">Try again</button>
    </main>
  );
}
