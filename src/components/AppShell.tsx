"use client";

import {
  Blocks,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  MonitorSmartphone,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const navigation = [
  { href: "/", label: "总览", description: "机房运行与待办", icon: LayoutDashboard },
  { href: "/devices", label: "设备机房", description: "台账、心跳与任务", icon: MonitorSmartphone },
  { href: "/sessions", label: "协助会话", description: "邀请码、授权与审计", icon: LifeBuoy },
  { href: "/deploy", label: "部署与接入", description: "网页能力边界与 Agent", icon: Blocks },
];

export default function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const q = query.trim();
    router.push(q ? `/devices?q=${encodeURIComponent(q)}` : "/devices");
  }

  const sidebar = (
    <div className="flex h-full flex-col bg-navy-950 text-slate-300">
      <div className="flex items-center gap-3 px-5 pb-6 pt-6">
        <div className="relative grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-500 to-cyan-400 text-white shadow-[0_16px_34px_-16px_rgba(47,124,246,0.95)]">
          <MonitorSmartphone className="h-6 w-6" />
          <span className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full border-2 border-navy-950 bg-emerald-400" />
        </div>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold tracking-tight text-white">
            校园远程协助台
          </p>
          <p className="truncate text-xs text-slate-400">LAN Support Console</p>
        </div>
      </div>

      <nav className="space-y-1.5 px-3">
        {navigation.map((item) => {
          const active =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "group relative flex items-center gap-3 rounded-2xl px-3.5 py-3 transition-all duration-200",
                active
                  ? "bg-white/10 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                  : "text-slate-400 hover:bg-white/[0.06] hover:text-white",
              )}
            >
              {active && (
                <span className="absolute left-0 top-1/2 h-7 w-1 -translate-y-1/2 rounded-r-full bg-gradient-to-b from-brand-400 to-cyan-300" />
              )}
              <Icon
                className={cn(
                  "h-5 w-5 shrink-0 transition-transform duration-200",
                  active ? "text-cyan-300" : "text-slate-500 group-hover:scale-105 group-hover:text-slate-300",
                )}
              />
              <span className="min-w-0">
                <span className="block text-sm font-semibold">{item.label}</span>
                <span
                  className={cn(
                    "block truncate text-[11px]",
                    active ? "text-slate-300" : "text-slate-500",
                  )}
                >
                  {item.description}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="mt-auto space-y-3 p-4">
        <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.09] to-white/[0.03] p-4">
          <div className="bg-grid-dark absolute inset-0 opacity-40" />
          <div className="relative">
            <div className="mb-3 inline-flex rounded-xl bg-emerald-400/15 p-2 text-emerald-300">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <p className="text-sm font-bold text-white">授权后操作</p>
            <p className="mt-1.5 text-xs leading-5 text-slate-400">
              仅用于学校自有或已获明确授权的设备。所有发起、授权、任务和结束动作均进入审计时间线。
            </p>
          </div>
        </div>
        <p className="px-1 text-[11px] leading-5 text-slate-600">
          Prototype · Next.js + PostgreSQL + WebRTC
        </p>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-72 lg:block">{sidebar}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <button
            type="button"
            aria-label="关闭导航"
            className="absolute inset-0 bg-navy-950/55 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="animate-pop absolute inset-y-0 left-0 w-[19rem] max-w-[86vw] shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      <div className="lg:pl-72">
        <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-[#eef3f9]/82 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1500px] items-center gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm lg:hidden"
              onClick={() => setMobileOpen((value) => !value)}
              aria-label={mobileOpen ? "关闭菜单" : "打开菜单"}
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>

            <form onSubmit={submitSearch} className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="搜索设备名、IP、机房或协助码…"
                className="h-11 w-full rounded-2xl border border-slate-200/80 bg-white/90 pl-10 pr-4 text-sm shadow-sm transition placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/10"
              />
            </form>

            <Link
              href="/sessions?new=1"
              className="hidden h-11 items-center gap-2 rounded-2xl bg-brand-600 px-4 text-sm font-bold text-white shadow-[0_14px_30px_-16px_rgba(29,95,216,0.9)] transition hover:bg-brand-700 active:scale-[0.98] sm:inline-flex"
            >
              <LifeBuoy className="h-4.5 w-4.5" />
              新建协助
            </Link>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1500px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </main>
      </div>
    </div>
  );
}
