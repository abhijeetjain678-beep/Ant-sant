"use client";
import Link from "next/link";

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <html>
      <body className="bg-ink-950 text-ink-100 min-h-screen flex items-center justify-center p-4">
        <div className="text-center max-w-md">
          <h1 className="text-5xl font-bold">Critical error</h1>
          <p className="mt-3 text-ink-300">{error.message}</p>
          <div className="mt-5 flex gap-2 justify-center">
            <button onClick={reset} className="btn-primary">Try again</button>
            <Link href="/" className="btn-secondary">Go home</Link>
          </div>
        </div>
      </body>
    </html>
  );
}
