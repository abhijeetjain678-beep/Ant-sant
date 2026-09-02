import { Globe, Bot, Database, Mail, Webhook, Shield, ArrowRight, Github, Twitter, Linkedin } from "lucide-react";
import Link from "next/link";

export const metadata = { title: "API Documentation" };

const ENDPOINTS = [
  { method: "POST", path: "/v1/search", desc: "Search and enrich leads by category + city", auth: true },
  { method: "POST", path: "/v1/leads/verify", desc: "Verify a single email or phone number", auth: true },
  { method: "GET", path: "/v1/leads/:id", desc: "Fetch a previously generated lead by ID", auth: true },
  { method: "POST", path: "/v1/campaigns", desc: "Create an outreach campaign", auth: true },
  { method: "GET", path: "/v1/campaigns/:id/stats", desc: "Get open / click / reply stats", auth: true },
  { method: "POST", path: "/v1/webhooks", desc: "Register a webhook for events", auth: true },
];

export default function DocsPage() {
  return (
    <div className="container-prose py-20">
      <div className="max-w-3xl">
        <div className="inline-flex items-center gap-2 rounded-full border border-brand-500/30 bg-brand-500/10 px-3 py-1 text-xs font-medium text-brand-200 mb-6">
          <Bot className="h-3.5 w-3.5" />
          REST API v1
        </div>
        <h1 className="text-5xl font-bold grad-text">Build with LeadForge</h1>
        <p className="mt-4 text-lg text-ink-300">
          A simple REST API for verified lead generation. Authenticate with an API key,
          query our discovery engine, and pipe results into your stack.
        </p>
      </div>

      <div className="mt-12 grid md:grid-cols-3 gap-4">
        <Capability icon={Globe} title="Global coverage" desc="240M+ businesses across 195 countries." />
        <Capability icon={Database} title="Real-time" desc="p95 latency under 800ms for typical queries." />
        <Capability icon={Shield} title="Compliance built-in" desc="GDPR, CAN-SPAM, opt-out propagation via webhooks." />
      </div>

      <section className="mt-16">
        <h2 className="text-2xl font-bold">Authentication</h2>
        <p className="mt-2 text-ink-300">All requests require an API key in the <code className="text-brand-300">Authorization</code> header.</p>
        <CodeBlock language="bash" code={`curl https://api.leadforge.ai/v1/search \\
  -H "Authorization: Bearer lf_xxxxxxxxxxxxxxxxxxxxxxxx" \\
  -H "Content-Type: application/json" \\
  -d '{"category":"restaurant","city":"New York","limit":50}'`} />
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Endpoints</h2>
        <div className="mt-4 card divide-y divide-ink-800">
          {ENDPOINTS.map((e) => (
            <div key={e.path} className="p-4 flex items-center gap-4">
              <span className={`text-xs font-mono px-2 py-1 rounded ${
                e.method === "GET" ? "bg-blue-500/10 text-blue-300" : "bg-emerald-500/10 text-emerald-300"
              }`}>{e.method}</span>
              <code className="text-sm text-ink-200">{e.path}</code>
              <span className="text-sm text-ink-400 flex-1">{e.desc}</span>
            </div>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Search response</h2>
        <CodeBlock language="json" code={`{
  "request_id": "req_8a3f2...",
  "leads": [
    {
      "id": "l_92ab...",
      "name": "Joe's Pizza",
      "category": "restaurant",
      "phone": "+12125551234",
      "email": "hello@joespizza.com",
      "website": "https://joespizza.com",
      "city": "New York",
      "score": 87,
      "level": "gold",
      "sources": ["osm", "web"]
    }
  ],
  "stats": {
    "found": 142,
    "after_filter": 87,
    "by_level": { "gold": 12, "silver": 38, "bronze": 37 },
    "elapsed_ms": 6123
  }
}`} />
      </section>

      <section className="mt-12">
        <h2 className="text-2xl font-bold">Webhooks</h2>
        <p className="mt-2 text-ink-300">Subscribe to <code className="text-brand-300">lead.verified</code>, <code className="text-brand-300">email.opened</code>, <code className="text-brand-300">email.replied</code> events.</p>
        <CodeBlock language="json" code={`{
  "event": "lead.verified",
  "data": {
    "lead_id": "l_92ab...",
    "score": 87,
    "level": "gold"
  },
  "timestamp": "2026-09-02T14:23:11Z"
}`} />
      </section>

      <section className="mt-16 card p-8 text-center">
        <h2 className="text-2xl font-bold">Ready to start building?</h2>
        <p className="mt-2 text-ink-300">Get an API key in 30 seconds.</p>
        <Link href="/signup" className="mt-4 btn-primary inline-flex">
          Get API key <ArrowRight className="h-4 w-4" />
        </Link>
      </section>
    </div>
  );
}

function Capability({ icon: Icon, title, desc }: { icon: any; title: string; desc: string }) {
  return (
    <div className="card p-5">
      <Icon className="h-5 w-5 text-brand-300" />
      <h3 className="mt-2 font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-ink-400">{desc}</p>
    </div>
  );
}

function CodeBlock({ code, language }: { code: string; language: string }) {
  return (
    <pre className="mt-4 rounded-xl bg-ink-900 border border-ink-800 p-4 overflow-x-auto text-sm">
      <div className="text-xs text-ink-500 mb-2 font-mono uppercase tracking-wider">{language}</div>
      <code className="text-ink-200 font-mono whitespace-pre">{code}</code>
    </pre>
  );
}
