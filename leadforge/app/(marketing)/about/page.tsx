export const metadata = { title: "About" };

export default function AboutPage() {
  return (
    <div className="container-prose py-20 max-w-3xl">
      <h1 className="text-5xl font-bold grad-text">We make B2B data honest.</h1>
      <p className="mt-4 text-lg text-ink-300">
        LeadForge was founded in 2026 with a simple mission: build the B2B
        database we'd want to use ourselves — verified, transparent, and priced
        like a tool, not a hostage negotiation.
      </p>

      <h2 className="mt-12 text-2xl font-bold">Why we exist</h2>
      <p className="mt-3 text-ink-300">
        The legacy B2B data industry is broken. Bloated databases, stale contacts,
        opaque scoring, and $50K/year contracts. We built LeadForge on top of
        open data and modern AI so anyone can find verified leads in 60 seconds —
        for the price of a SaaS subscription.
      </p>

      <h2 className="mt-12 text-2xl font-bold">How we make money</h2>
      <ul className="mt-3 space-y-2 text-ink-300">
        <li>• <strong>Subscriptions</strong> — $49–$399/mo for SaaS access</li>
        <li>• <strong>Pay-as-you-go</strong> — $0.50/lead for occasional buyers</li>
        <li>• <strong>API access</strong> — $999/mo for embedded use cases</li>
        <li>• <strong>White-label</strong> — $2,500/mo for agencies</li>
      </ul>

      <h2 className="mt-12 text-2xl font-bold">The team</h2>
      <p className="mt-3 text-ink-300">
        We're a remote-first team of data engineers, ex-sales-leaders, and AI
        researchers. Backed by operators from OpenStreetMap, Apollo, and ZoomInfo.
      </p>

      <div className="mt-12 card p-6">
        <h3 className="font-bold">Contact</h3>
        <p className="mt-2 text-sm text-ink-300">
          Email: <a className="text-brand-300" href="mailto:hello@leadforge.ai">hello@leadforge.ai</a><br />
          Press: <a className="text-brand-300" href="mailto:press@leadforge.ai">press@leadforge.ai</a>
        </p>
      </div>
    </div>
  );
}
