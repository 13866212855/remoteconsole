export type SignalPayload = {
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  text?: string;
  message?: string;
  acknowledged?: boolean;
  at?: string;
  [key: string]: unknown;
};

export type SignalMessageDTO = {
  id: string;
  sessionId: string;
  sender: "admin" | "guest" | "system" | string;
  kind:
    | "offer"
    | "answer"
    | "ice-candidate"
    | "chat"
    | "control-request"
    | "control-ack"
    | "presence"
    | string;
  payload: SignalPayload;
  createdAt: string;
};

export type SessionDetailsDTO = {
  id: string;
  code: string;
  title: string;
  guestName: string | null;
  deviceId: string | null;
  status: string;
  purpose: string | null;
  consent: boolean;
  screenShared: boolean;
  createdAt: string;
  consentAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  expiresAt: string | null;
  device?: {
    id: string;
    name: string;
    ipAddress: string | null;
    os: string;
    classroom?: { id: string; name: string } | null;
  } | null;
  events?: AuditEventDTO[];
};

export type AuditEventDTO = {
  id: string;
  actor: string;
  action: string;
  message: string | null;
  createdAt: string;
};
