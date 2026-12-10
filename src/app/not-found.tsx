import { ArrowLeft, Compass, LifeBuoy } from "lucide-react";
import Link from "next/link";

export default function NotFound() {
  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden px-4 py-16">
      <div className="bg-grid-light pointer-events-none absolute inset-0 [mask-image:radial-gradient(circle_at_center,black,transparent_72%)]" />
      <div className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-brand-500/15 blur-3xl" />
      <section className="glass-panel relative w-full max-w-xl rounded-[2rem] p-8 text-center sm:p-12">
        <div className="mx-auto grid h-16 w-16 place-items-center rounded-[1.5rem] bg-navy-950 text-cyan-200 shadow-xl">
          <Compass className="h-8 w-8" />
        </div>
        <p className="mt-6 font-mono text-sm font-black uppercase tracking-[0.28em] text-brand-600">
          404 · Route not found
        </p>
        <h1 className="mt-3 text-3xl font-black tracking-[-0.04em] text-slate-950 sm:text-5xl">
          页面或协助码不存在
        </h1>
        <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-slate-600">
          链接可能输入错误、会话已过期，或该协助码尚未在当前控制台创建。请向管理员确认最新邀请链接。
        </p>
        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
          <Link
            href="/"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl bg-brand-600 px-5 text-sm font-black text-white transition hover:bg-brand-700"
          >
            <ArrowLeft className="h-4.5 w-4.5" />
            返回总览
          </Link>
          <Link
            href="/sessions"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white px-5 text-sm font-black text-slate-800 transition hover:bg-slate-50"
          >
            <LifeBuoy className="h-4.5 w-4.5 text-brand-600" />
            查看协助会话
          </Link>
        </div>
      </section>
    </main>
  );
}
