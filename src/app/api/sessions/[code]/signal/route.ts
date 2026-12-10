import { NextResponse } from "next/server";
import { db } from "@/db";
import { signalMessages, supportSessions } from "@/db/schema";
import { asc, eq } from "drizzle-orm";

export const dynamic = "force-dynamic";

const validSenders = ["admin", "guest", "system"];
const validKinds = [
  "offer",
  "answer",
  "ice-candidate",
  "chat",
  "control-request",
  "control-ack",
  "presence",
];

async function findSession(code: string) {
  return db.query.supportSessions.findFirst({
    where: eq(supportSessions.code, code),
    columns: { id: true, code: true, status: true },
  });
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const session = await findSession(code);
  if (!session) {
    return NextResponse.json({ error: "协助码不存在" }, { status: 404 });
  }

  const messages = await db
    .select()
    .from(signalMessages)
    .where(eq(signalMessages.sessionId, session.id))
    .orderBy(asc(signalMessages.createdAt), asc(signalMessages.id))
    .limit(300);

  return NextResponse.json({ messages });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const body = (await request.json().catch(() => null)) as {
    sender?: string;
    kind?: string;
    payload?: Record<string, unknown>;
  } | null;

  const session = await findSession(code);
  if (!session) {
    return NextResponse.json({ error: "协助码不存在" }, { status: 404 });
  }

  if (!body) {
    return NextResponse.json({ error: "请求内容无效" }, { status: 400 });
  }

  const sender = body.sender ?? "";
  const kind = body.kind ?? "";
  if (!validSenders.includes(sender) || !validKinds.includes(kind)) {
    return NextResponse.json({ error: "信令发送方或类型无效" }, { status: 400 });
  }

  const payload =
    body.payload && typeof body.payload === "object" ? body.payload : {};

  const [message] = await db
    .insert(signalMessages)
    .values({
      sessionId: session.id,
      sender,
      kind,
      payload,
    })
    .returning();

  return NextResponse.json({ message }, { status: 201 });
}
