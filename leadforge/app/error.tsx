"use client";
import Link from "next/link";

export default function Error({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="min-h-[60vh] flex items-center justify-center container-prose">
      <div className="text-center">
        <h1 className="text-5xl font-bold">Something went wrong</h1>
        <p className="mt-3 text-ink-300">{error.message || "An unexpected error occurred."}</p>
        <div className="mt-5 flex gap-2 justify-center">
          <button onClick={reset} className="btn-primary">Try again</button>
          <Link href="/" className="btn-secondary">Go home</Link>
        </div>
      </div>
    </div>
  );
}
