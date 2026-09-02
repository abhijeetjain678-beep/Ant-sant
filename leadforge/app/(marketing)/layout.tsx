import Link from "next/link";
import { getCurrentUser } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { ArrowRight, LogIn, UserPlus } from "lucide-react";

export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-ink-800/60 bg-ink-950/80 backdrop-blur-md sticky top-0 z-50">
        <div className="container-prose flex h-16 items-center justify-between">
          <Link href="/" className="flex items-center gap-2">
            <Logo className="h-8 w-8" />
            <span className="text-lg font-bold grad-text">LeadForge AI</span>
          </Link>
          <nav className="hidden md:flex items-center gap-6 text-sm">
            <Link href="/#features" className="text-ink-300 hover:text-white transition">Features</Link>
            <Link href="/pricing" className="text-ink-300 hover:text-white transition">Pricing</Link>
            <Link href="/docs" className="text-ink-300 hover:text-white transition">API Docs</Link>
            <Link href="/about" className="text-ink-300 hover:text-white transition">About</Link>
          </nav>
          <div className="flex items-center gap-2">
            {user ? (
              <Link href="/dashboard" className="btn-primary">
                Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link href="/login" className="btn-ghost hidden sm:inline-flex">
                  <LogIn className="h-4 w-4" /> Sign in
                </Link>
                <Link href="/signup" className="btn-primary">
                  <UserPlus className="h-4 w-4" /> Get started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer className="border-t border-ink-800/60 py-10 mt-20">
        <div className="container-prose grid grid-cols-2 md:grid-cols-5 gap-8 text-sm">
          <div className="col-span-2">
            <div className="flex items-center gap-2 mb-3">
              <Logo className="h-7 w-7" />
              <span className="font-bold">LeadForge AI</span>
            </div>
            <p className="text-ink-400 max-w-xs">
              Verified B2B lead intelligence. Built on open data + AI.
            </p>
            <p className="text-xs text-ink-500 mt-4">© {new Date().getFullYear()} LeadForge AI, Inc.</p>
          </div>
          <div>
            <h4 className="font-semibold text-ink-200 mb-3">Product</h4>
            <ul className="space-y-2 text-ink-400">
              <li><Link href="/pricing">Pricing</Link></li>
              <li><Link href="/docs">API</Link></li>
              <li><Link href="/changelog">Changelog</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-ink-200 mb-3">Company</h4>
            <ul className="space-y-2 text-ink-400">
              <li><Link href="/about">About</Link></li>
              <li><Link href="/blog">Blog</Link></li>
              <li><Link href="/contact">Contact</Link></li>
            </ul>
          </div>
          <div>
            <h4 className="font-semibold text-ink-200 mb-3">Legal</h4>
            <ul className="space-y-2 text-ink-400">
              <li><Link href="/privacy">Privacy</Link></li>
              <li><Link href="/terms">Terms</Link></li>
              <li><Link href="/dpa">DPA</Link></li>
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
