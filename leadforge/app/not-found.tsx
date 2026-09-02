import Link from "next/link";

export default function NotFound() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center container-prose">
      <div className="text-center">
        <h1 className="text-7xl font-bold grad-text-brand">404</h1>
        <p className="mt-3 text-lg text-ink-300">This page doesn't exist.</p>
        <Link href="/" className="mt-5 inline-flex btn-primary">Back home</Link>
      </div>
    </div>
  );
}
