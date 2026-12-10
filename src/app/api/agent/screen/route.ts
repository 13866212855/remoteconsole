import { NextResponse } from "next/server";
import { db } from "@/db";
import { deviceScreens, devices } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/**
 * Agent 上传屏幕截图。
 * 仅在内网、已授权设备上使用；生产环境应增加设备密钥与签名校验。
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    enrollmentCode?: string;
    imageBase64?: string;
    screenWidth?: number;
    screenHeight?: number;
  } | null;

  const enrollmentCode = body?.enrollmentCode?.trim();
  if (!enrollmentCode) {
    return NextResponse.json({ error: "缺少 enrollmentCode" }, { status: 400 });
  }

  const [device] = await db
    .select()
    .from(devices)
    .where(eq(devices.enrollmentCode, enrollmentCode))
    .limit(1);
  if (!device) {
    return NextResponse.json({ error: "接入码无效" }, { status: 404 });
  }

  const imageBase64 = body?.imageBase64 ?? "";
  if (!imageBase64 || imageBase64.length > 24 * 1024 * 1024) {
    return NextResponse.json({ error: "截图数据为空或过大" }, { status: 400 });
  }

  await db
    .insert(deviceScreens)
    .values({
      deviceId: device.id,
      imageBase64,
      screenWidth: Number(body?.screenWidth) || 0,
      screenHeight: Number(body?.screenHeight) || 0,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: deviceScreens.deviceId,
      set: {
        imageBase64,
        screenWidth: Number(body?.screenWidth) || 0,
        screenHeight: Number(body?.screenHeight) || 0,
        updatedAt: new Date(),
      },
    });

  return NextResponse.json({ ok: true });
}
