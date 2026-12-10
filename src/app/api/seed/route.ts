import { NextResponse } from "next/server";
import { ensureSeed } from "@/lib/seed";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await ensureSeed();
    return NextResponse.json({ ok: true, message: "演示数据已就绪" });
  } catch (error) {
    console.error("Seed failed", error);
    return NextResponse.json(
      { ok: false, error: "演示数据初始化失败" },
      { status: 500 },
    );
  }
}
