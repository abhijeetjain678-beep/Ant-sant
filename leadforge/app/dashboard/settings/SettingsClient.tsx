"use client";

import { useState, useTransition } from "react";
import { Save, Loader2, User, Building, Mail, AlertTriangle } from "lucide-react";
import { updateProfileAction } from "./actions";
import { useRouter } from "next/navigation";

export default function SettingsClient({ user }: { user: any }) {
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [company, setCompany] = useState(user.company || "");
  const [pending, startTransition] = useTransition();
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const save = () => {
    startTransition(async () => {
      const res = await updateProfileAction({ name, company });
      if (res?.ok) {
        setSavedAt(new Date().toLocaleTimeString());
        router.refresh();
      }
    });
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div>
        <h1 className="text-3xl font-bold flex items-center gap-2">
          <User className="h-7 w-7 text-brand-300" />
          Settings
        </h1>
        <p className="text-ink-400 mt-1">Manage your account preferences.</p>
      </div>

      <div className="card p-5">
        <h2 className="font-bold mb-4">Profile</h2>
        <div className="space-y-4">
          <div>
            <label className="label">Name</label>
            <input value={name} onChange={(e) => setName(e.target.value)} className="input" />
          </div>
          <div>
            <label className="label">Email</label>
            <input value={user.email} disabled className="input opacity-60" />
            <p className="text-xs text-ink-500 mt-1">Email changes require verification. Contact support.</p>
          </div>
          <div>
            <label className="label">Company</label>
            <input value={company} onChange={(e) => setCompany(e.target.value)} className="input" placeholder="Acme Inc" />
          </div>
        </div>
        <div className="mt-4 flex items-center gap-3">
          <button onClick={save} disabled={pending} className="btn-primary text-sm">
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save changes
          </button>
          {savedAt && <span className="text-xs text-emerald-300">Saved at {savedAt}</span>}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="font-bold mb-2">Account</h2>
        <dl className="text-sm space-y-1.5">
          <div className="flex justify-between"><dt className="text-ink-400">Plan</dt><dd className="capitalize">{user.plan}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-400">Status</dt><dd className="capitalize">{user.subscriptionStatus}</dd></div>
          <div className="flex justify-between"><dt className="text-ink-400">Member since</dt><dd>{new Date(user.createdAt).toLocaleDateString()}</dd></div>
          {user.trialEndsAt && <div className="flex justify-between"><dt className="text-ink-400">Trial ends</dt><dd>{new Date(user.trialEndsAt).toLocaleDateString()}</dd></div>}
          {user.lastLoginAt && <div className="flex justify-between"><dt className="text-ink-400">Last login</dt><dd>{new Date(user.lastLoginAt).toLocaleString()}</dd></div>}
        </dl>
      </div>

      <div className="card p-5 border-red-500/30">
        <h2 className="font-bold mb-2 flex items-center gap-2 text-red-300">
          <AlertTriangle className="h-4 w-4" /> Danger zone
        </h2>
        <p className="text-sm text-ink-400 mb-3">
          Deleting your account is permanent. All leads, campaigns, and API keys will be removed.
        </p>
        <button disabled className="btn-ghost text-sm text-red-300 border border-red-500/30">
          Delete account
        </button>
        <p className="text-xs text-ink-500 mt-2">Contact support@leadforge.ai to delete your account.</p>
      </div>
    </div>
  );
}
