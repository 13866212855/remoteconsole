/**
 * 幂等自动建表（由部署修复生成）
 *
 * 目的：新部署的 PostgreSQL 是空库，首页的 Server Component 会立即查询
 * classrooms 等表；若表不存在会抛错，生产环境只显示 React #441。
 * 这里用 CREATE TABLE IF NOT EXISTS / DO ... EXCEPTION 保证可重复执行，
 * 由 ensureSeed() 在播种前调用一次。
 */
import { db } from "@/db";
import { sql } from "drizzle-orm";

const statements: string[] = [
  // ---------- 枚举类型 ----------
  `DO $$ BEGIN CREATE TYPE "device_status" AS ENUM ('online','offline','maintenance'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE "session_status" AS ENUM ('waiting','consented','active','ended','declined','expired'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN CREATE TYPE "job_status" AS ENUM ('queued','dispatched','running','completed','failed','canceled'); EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,

  // ---------- 数据表 ----------
  `CREATE TABLE IF NOT EXISTS "classrooms" (
    "id" text PRIMARY KEY NOT NULL,
    "name" text NOT NULL,
    "campus" text DEFAULT '主校区' NOT NULL,
    "room_number" text,
    "subnet" text,
    "admin_name" text,
    "notes" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "devices" (
    "id" text PRIMARY KEY NOT NULL,
    "classroom_id" text,
    "name" text NOT NULL,
    "hostname" text,
    "os" text DEFAULT 'Windows 11 教育版' NOT NULL,
    "ip_address" text,
    "mac_address" text,
    "status" "device_status" DEFAULT 'offline' NOT NULL,
    "agent_version" text,
    "enrollment_code" text NOT NULL UNIQUE,
    "last_seen_at" timestamp with time zone,
    "notes" text,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "support_sessions" (
    "id" text PRIMARY KEY NOT NULL,
    "code" text NOT NULL UNIQUE,
    "title" text DEFAULT '临时远程协助' NOT NULL,
    "guest_name" text,
    "device_id" text,
    "status" "session_status" DEFAULT 'waiting' NOT NULL,
    "purpose" text,
    "consent" boolean DEFAULT false NOT NULL,
    "consent_at" timestamp with time zone,
    "screen_shared" boolean DEFAULT false NOT NULL,
    "started_at" timestamp with time zone,
    "ended_at" timestamp with time zone,
    "expires_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "remote_jobs" (
    "id" text PRIMARY KEY NOT NULL,
    "device_id" text NOT NULL,
    "type" text NOT NULL,
    "title" text NOT NULL,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "status" "job_status" DEFAULT 'queued' NOT NULL,
    "result" text,
    "requested_by" text DEFAULT '运维管理员' NOT NULL,
    "dispatched_at" timestamp with time zone,
    "completed_at" timestamp with time zone,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "audit_events" (
    "id" text PRIMARY KEY NOT NULL,
    "session_id" text,
    "device_id" text,
    "actor" text DEFAULT '管理员' NOT NULL,
    "action" text NOT NULL,
    "message" text,
    "metadata" jsonb,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "signal_messages" (
    "id" text PRIMARY KEY NOT NULL,
    "session_id" text NOT NULL,
    "sender" text NOT NULL,
    "kind" text NOT NULL,
    "payload" jsonb DEFAULT '{}'::jsonb NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  `CREATE TABLE IF NOT EXISTS "device_screens" (
    "device_id" text PRIMARY KEY NOT NULL,
    "image_base64" text NOT NULL,
    "screen_width" integer NOT NULL DEFAULT 0,
    "screen_height" integer NOT NULL DEFAULT 0,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL
  );`,

  // ---------- 索引 ----------
  `CREATE INDEX IF NOT EXISTS "devices_classroom_id_idx" ON "devices" USING btree ("classroom_id");`,
  `CREATE INDEX IF NOT EXISTS "devices_status_idx" ON "devices" USING btree ("status");`,
  `CREATE INDEX IF NOT EXISTS "support_sessions_code_idx" ON "support_sessions" USING btree ("code");`,
  `CREATE INDEX IF NOT EXISTS "support_sessions_device_id_idx" ON "support_sessions" USING btree ("device_id");`,
  `CREATE INDEX IF NOT EXISTS "support_sessions_status_idx" ON "support_sessions" USING btree ("status");`,
  `CREATE INDEX IF NOT EXISTS "remote_jobs_device_id_idx" ON "remote_jobs" USING btree ("device_id");`,
  `CREATE INDEX IF NOT EXISTS "remote_jobs_status_idx" ON "remote_jobs" USING btree ("status");`,
  `CREATE INDEX IF NOT EXISTS "audit_events_session_id_idx" ON "audit_events" USING btree ("session_id");`,
  `CREATE INDEX IF NOT EXISTS "audit_events_device_id_idx" ON "audit_events" USING btree ("device_id");`,
  `CREATE INDEX IF NOT EXISTS "audit_events_created_at_idx" ON "audit_events" USING btree ("created_at");`,
  `CREATE INDEX IF NOT EXISTS "signal_messages_session_id_idx" ON "signal_messages" USING btree ("session_id");`,
  `CREATE INDEX IF NOT EXISTS "signal_messages_created_at_idx" ON "signal_messages" USING btree ("created_at");`,

  // ---------- 外键（容错重复创建） ----------
  `DO $$ BEGIN ALTER TABLE "devices" ADD CONSTRAINT "devices_classroom_id_fk" FOREIGN KEY ("classroom_id") REFERENCES "classrooms"("id") ON DELETE set null; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "support_sessions" ADD CONSTRAINT "support_sessions_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE set null; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "remote_jobs" ADD CONSTRAINT "remote_jobs_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE cascade; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "support_sessions"("id") ON DELETE cascade; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE set null; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "signal_messages" ADD CONSTRAINT "signal_messages_session_id_fk" FOREIGN KEY ("session_id") REFERENCES "support_sessions"("id") ON DELETE cascade; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
  `DO $$ BEGIN ALTER TABLE "device_screens" ADD CONSTRAINT "device_screens_device_id_fk" FOREIGN KEY ("device_id") REFERENCES "devices"("id") ON DELETE cascade; EXCEPTION WHEN duplicate_object THEN NULL; END $$;`,
];

let migrationPromise: Promise<void> | null = null;

/** 执行一次建表（幂等），失败后允许下次请求重试。 */
export function ensureSchema(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      for (const statement of statements) {
        await db.execute(sql.raw(statement));
      }
    })().catch((error) => {
      migrationPromise = null;
      throw error;
    });
  }
  return migrationPromise;
}
