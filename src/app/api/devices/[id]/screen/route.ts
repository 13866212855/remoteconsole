import { NextResponse } from "next/server";
import { db } from "@/db";
import { deviceScreens } from "@/db/schema";
import { eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

/** 读取设备最新屏幕截图（管理端远程控制面板轮询）。 */
export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const [screen] = await db
    .select()
    .from(deviceScreens)
    .where(eq(deviceScreens.deviceId, id))
    .limit(1);

  if (!screen) {
    return NextResponse.json({ screen: null });
  }

  return NextResponse.json({
    screen: {
      imageBase64: screen.imageBase64,
      screenWidth: screen.screenWidth,
      screenHeight: screen.screenHeight,
      updatedAt: screen.updatedAt.toISOString(),
    },
  });
}
