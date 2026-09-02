"use client";

import { useState, useTransition } from "react";
import { Key, Plus, Copy, Trash2, Loader2, Check, AlertTriangle, Code } from "lucide-react";
import { createApiKeyAction, deleteApiKeyAction } from "./actions";

export default function ApiKeysClient({ initial }: { initial: any[] }) {
  const [keys, setKeys] = useState(initial);
  const [showNew, setShowNew] = useState(false);
  const [name, setName] = useState("");
  const [pending, startTransition] = useTransition();
  const [justCreated, setJustCreated] = useState<{ name: string; key: string } | null>(null);
  const [copied, setCopied] = useState(false);

  const create = () => {
    if (!name.trim()) return;
    startTransition(async () => {
      const res = await createApiKeyAction({ name: name.trim() });
      if (res?.ok && res.key && res.plaintextKey) {
        setJustCreated({ name: res.key.name, key: res.plaintextKey });
        setKeys((cur) => [...cur, res.key]);
        setName("");
        setShowNew(false);
      }
    });
  };

  const remove = (id: string) => {
    if (!confirm("Delete this API key? Any apps using it will lose access.")) return;
    startTransition(async () => {
      await deleteApiKeyAction(id);
      setKeys((cur) => cur.filter((k) => k.id !== id));
    });
  };

  const copy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-2">
            <Key className="h-7 w-7 text-brand-300" />
            API Keys
          </h1>
          <p className="text-ink-400 mt-1">Use API keys to integrate LeadForge into your stack.</p>
        </div>
        <button onClick={() => setShowNew(true)} className="btn-primary text-sm">
          <Plus className="h-4 w-4" /> New key
        </button>
      </div>

      {justCreated && (
        <div className="card p-4 border-emerald-500/30 bg-emerald-500/5">
          <div className="flex items-start gap-3">
            <Check className="h-5 w-5 text-emerald-300 flex-shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0">
              <div className="font-semibold text-emerald-200">Key created: {justCreated.name}</div>
              <p className="text-xs text-emerald-300/80 mt-0.5">Copy this now — you won't see it again.</p>
              <div className="mt-2 flex items-center gap-2">
                <code className="flex-1 bg-ink-950 border border-ink-700 rounded px-3 py-2 text-sm font-mono break-all">
                  {justCreated.key}
                </code>
                <button onClick={() => copy(justCreated.key)} className="btn-secondary text-sm">
                  {copied ? <><Check className="h-4 w-4" /> Copied</> : <><Copy className="h-4 w-4" /> Copy</>}
                </button>
              </div>
            </div>
            <button onClick={() => setJustCreated(null)} className="btn-ghost p-1.5 text-xs">Dismiss</button>
          </div>
        </div>
      )}

      <div className="card p-5">
        <h2 className="font-bold mb-3 flex items-center gap-2"><Code className="h-4 w-4" /> Quick start</h2>
        <pre className="rounded-lg bg-ink-950 border border-ink-800 p-3 text-xs overflow-x-auto">
{`curl https://api.leadforge.ai/v1/search \\
  -H "Authorization: Bearer YOUR_API_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{
    "category": "restaurant",
    "city": "New York",
    "limit": 50,
    "minLevel": "silver"
  }'`}
        </pre>
      </div>

      {keys.length === 0 ? (
        <div className="card p-10 text-center">
          <Key className="h-10 w-10 mx-auto text-ink-600" />
          <h3 className="mt-3 font-semibold">No API keys yet</h3>
          <p className="mt-1 text-sm text-ink-400">Create your first key to start using the API.</p>
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-ink-900/60 text-xs uppercase text-ink-400">
              <tr>
                <th className="px-4 py-3 text-left">Name</th>
                <th className="px-4 py-3 text-left">Key</th>
                <th className="px-4 py-3 text-left">Created</th>
                <th className="px-4 py-3 text-left">Last used</th>
                <th className="px-4 py-3 text-right"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-800">
              {keys.map((k) => (
                <tr key={k.id}>
                  <td className="px-4 py-3 font-medium">{k.name}</td>
                  <td className="px-4 py-3 font-mono text-xs text-ink-400">{k.prefix}…</td>
                  <td className="px-4 py-3 text-xs text-ink-500">{new Date(k.createdAt).toLocaleDateString()}</td>
                  <td className="px-4 py-3 text-xs text-ink-500">{k.lastUsedAt ? new Date(k.lastUsedAt).toLocaleString() : "Never"}</td>
                  <td className="px-4 py-3 text-right">
                    <button onClick={() => remove(k.id)} disabled={pending} className="text-red-300 hover:text-red-200">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {showNew && (
        <div className="fixed inset-0 bg-ink-950/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="card max-w-md w-full p-5">
            <h2 className="text-lg font-bold mb-3">New API key</h2>
            <label className="label">Name</label>
            <input
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="input mb-4"
              placeholder="e.g. Production server"
            />
            <div className="flex items-center gap-2 justify-end">
              <button onClick={() => setShowNew(false)} className="btn-ghost">Cancel</button>
              <button onClick={create} disabled={pending || !name.trim()} className="btn-primary">
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Create"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
