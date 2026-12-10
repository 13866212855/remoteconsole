import { relations } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

const idColumn = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAtColumn = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const deviceStatusEnum = pgEnum("device_status", [
  "online",
  "offline",
  "maintenance",
]);

export const sessionStatusEnum = pgEnum("session_status", [
  "waiting",
  "consented",
  "active",
  "ended",
  "declined",
  "expired",
]);

export const jobStatusEnum = pgEnum("job_status", [
  "queued",
  "dispatched",
  "running",
  "completed",
  "failed",
  "canceled",
]);

export const classrooms = pgTable("classrooms", {
  id: idColumn(),
  name: text("name").notNull(),
  campus: text("campus").notNull().default("主校区"),
  roomNumber: text("room_number"),
  subnet: text("subnet"),
  adminName: text("admin_name"),
  notes: text("notes"),
  createdAt: createdAtColumn(),
});

export const devices = pgTable(
  "devices",
  {
    id: idColumn(),
    classroomId: text("classroom_id").references(() => classrooms.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    hostname: text("hostname"),
    os: text("os").notNull().default("Windows 11 教育版"),
    ipAddress: text("ip_address"),
    macAddress: text("mac_address"),
    status: deviceStatusEnum("status").notNull().default("offline"),
    agentVersion: text("agent_version"),
    enrollmentCode: text("enrollment_code").notNull().unique(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("devices_classroom_id_idx").on(table.classroomId),
    index("devices_status_idx").on(table.status),
  ],
);

export const supportSessions = pgTable(
  "support_sessions",
  {
    id: idColumn(),
    code: text("code").notNull().unique(),
    title: text("title").notNull().default("临时远程协助"),
    guestName: text("guest_name"),
    deviceId: text("device_id").references(() => devices.id, {
      onDelete: "set null",
    }),
    status: sessionStatusEnum("status").notNull().default("waiting"),
    purpose: text("purpose"),
    consent: boolean("consent").notNull().default(false),
    consentAt: timestamp("consent_at", { withTimezone: true }),
    screenShared: boolean("screen_shared").notNull().default(false),
    startedAt: timestamp("started_at", { withTimezone: true }),
    endedAt: timestamp("ended_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("support_sessions_code_idx").on(table.code),
    index("support_sessions_device_id_idx").on(table.deviceId),
    index("support_sessions_status_idx").on(table.status),
  ],
);

export const remoteJobs = pgTable(
  "remote_jobs",
  {
    id: idColumn(),
    deviceId: text("device_id")
      .notNull()
      .references(() => devices.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    title: text("title").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    status: jobStatusEnum("status").notNull().default("queued"),
    result: text("result"),
    requestedBy: text("requested_by").notNull().default("运维管理员"),
    dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: createdAtColumn(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("remote_jobs_device_id_idx").on(table.deviceId),
    index("remote_jobs_status_idx").on(table.status),
  ],
);

export const auditEvents = pgTable(
  "audit_events",
  {
    id: idColumn(),
    sessionId: text("session_id").references(() => supportSessions.id, {
      onDelete: "cascade",
    }),
    deviceId: text("device_id").references(() => devices.id, {
      onDelete: "set null",
    }),
    actor: text("actor").notNull().default("管理员"),
    action: text("action").notNull(),
    message: text("message"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("audit_events_session_id_idx").on(table.sessionId),
    index("audit_events_device_id_idx").on(table.deviceId),
    index("audit_events_created_at_idx").on(table.createdAt),
  ],
);

export const signalMessages = pgTable(
  "signal_messages",
  {
    id: idColumn(),
    sessionId: text("session_id")
      .notNull()
      .references(() => supportSessions.id, { onDelete: "cascade" }),
    sender: text("sender").notNull(),
    kind: text("kind").notNull(),
    payload: jsonb("payload")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: createdAtColumn(),
  },
  (table) => [
    index("signal_messages_session_id_idx").on(table.sessionId),
    index("signal_messages_created_at_idx").on(table.createdAt),
  ],
);

export const deviceScreens = pgTable("device_screens", {
  deviceId: text("device_id")
    .primaryKey()
    .notNull()
    .references(() => devices.id, { onDelete: "cascade" }),
  imageBase64: text("image_base64").notNull(),
  screenWidth: integer("screen_width").notNull().default(0),
  screenHeight: integer("screen_height").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const classroomsRelations = relations(classrooms, ({ many }) => ({
  devices: many(devices),
}));

export const devicesRelations = relations(devices, ({ one, many }) => ({
  classroom: one(classrooms, {
    fields: [devices.classroomId],
    references: [classrooms.id],
  }),
  sessions: many(supportSessions),
  jobs: many(remoteJobs),
  auditEvents: many(auditEvents),
}));

export const supportSessionsRelations = relations(
  supportSessions,
  ({ one, many }) => ({
    device: one(devices, {
      fields: [supportSessions.deviceId],
      references: [devices.id],
    }),
    events: many(auditEvents),
    signals: many(signalMessages),
  }),
);

export const remoteJobsRelations = relations(remoteJobs, ({ one }) => ({
  device: one(devices, {
    fields: [remoteJobs.deviceId],
    references: [devices.id],
  }),
}));

export const auditEventsRelations = relations(auditEvents, ({ one }) => ({
  session: one(supportSessions, {
    fields: [auditEvents.sessionId],
    references: [supportSessions.id],
  }),
  device: one(devices, {
    fields: [auditEvents.deviceId],
    references: [devices.id],
  }),
}));

export const signalMessagesRelations = relations(signalMessages, ({ one }) => ({
  session: one(supportSessions, {
    fields: [signalMessages.sessionId],
    references: [supportSessions.id],
  }),
}));
