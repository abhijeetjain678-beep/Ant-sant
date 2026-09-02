import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser, isAdmin } from "@/lib/auth";
import { Logo } from "@/components/Logo";
import { LogOut, LayoutDashboard, Search, Users, Mail, CreditCard, Settings, Key, BarChart3, DollarSign, Bot, Server, Target } from "lucide-react";
import { logoutAction } from "../(marketing)/login/actions";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const admin = isAdmin(user);

  return (
    <div className="min-h-screen flex">
      <aside className="hidden md:flex w-60 flex-col border-r border-ink-800 bg-ink-900/40 sticky top-0 h-screen">
        <div className="p-5 border-b border-ink-800">
          <Link href="/dashboard" className="flex items-center gap-2">
            <Logo className="h-7 w-7" />
            <span className="font-bold grad-text">LeadForge</span>
          </Link>
        </div>
        <nav className="flex-1 p-3 space-y-1 text-sm">
          <NavItem href="/dashboard" icon={LayoutDashboard} label="Overview" />
          <NavItem href="/dashboard/search" icon={Search} label="Search Leads" />
          <NavItem href="/dashboard/leads" icon={Users} label="My Leads" />
          <NavItem href="/dashboard/outreach" icon={Mail} label="Outreach" />
          <NavItem href="/dashboard/analytics" icon={BarChart3} label="Analytics" />
          <NavItem href="/dashboard/revenue" icon={DollarSign} label="Revenue" />
          {admin && <NavItem href="/dashboard/agent" icon={Bot} label="Agent" />}
          {admin && <NavItem href="/dashboard/sales-agent" icon={Target} label="Sales Agent" />}
          {admin && <NavItem href="/dashboard/status" icon={Server} label="Autonomy" />}
          <div className="pt-4 mt-4 border-t border-ink-800">
            <NavItem href="/dashboard/api-keys" icon={Key} label="API Keys" />
            <NavItem href="/dashboard/billing" icon={CreditCard} label="Billing" />
            <NavItem href="/dashboard/settings" icon={Settings} label="Settings" />
          </div>
        </nav>
        <div className="p-3 border-t border-ink-800">
          <div className="px-3 py-2 text-xs">
            <div className="text-ink-200 font-semibold truncate">{user.name}</div>
            <div className="text-ink-500 truncate">{user.email}</div>
            <div className="mt-1 inline-flex badge-gold capitalize">{user.plan}</div>
          </div>
          <form action={logoutAction}>
            <button type="submit" className="btn-ghost w-full justify-start text-sm">
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </form>
        </div>
      </aside>

      <div className="flex-1 min-w-0">
        <header className="md:hidden border-b border-ink-800 bg-ink-900/60 backdrop-blur sticky top-0 z-30">
          <div className="flex items-center justify-between p-4">
            <Link href="/dashboard" className="flex items-center gap-2">
              <Logo className="h-7 w-7" />
              <span className="font-bold">LeadForge</span>
            </Link>
            <form action={logoutAction}>
              <button type="submit" className="btn-ghost text-sm">
                <LogOut className="h-4 w-4" />
              </button>
            </form>
          </div>
        </header>
        <main className="p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

function NavItem({ href, icon: Icon, label }: { href: string; icon: any; label: string }) {
  return (
    <Link href={href} className="flex items-center gap-3 px-3 py-2 rounded-lg text-ink-300 hover:bg-ink-800/60 hover:text-white transition">
      <Icon className="h-4 w-4" />
      {label}
    </Link>
  );
}
