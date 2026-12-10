"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  SessionDetailsDTO,
  SignalMessageDTO,
} from "@/lib/session-types";

/**
 * 安全解析响应体：服务端偶发 500 / 网关空响应时 response.json() 会抛出
 * "Unexpected end of JSON input"，这里统一兜底成可读错误，避免原始异常
 * 直接显示在页面上。
 */
async function readJson<T>(response: Response): Promise<T> {
  if (!response.ok) {
    let detail = "";
    try {
      const text = await response.text();
      if (text) detail = JSON.parse(text)?.error ?? "";
    } catch {
      // 忽略：非 JSON 错误体时仅保留状态码提示
    }
    throw new Error(detail || `请求失败（HTTP ${response.status}）`);
  }
  const text = await response.text();
  if (!text.trim()) {
    throw new Error("服务暂时无响应，请稍后重试");
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("服务返回的数据格式异常，请稍后重试");
  }
}

export function useSignalingRoom(
  code: string,
  initialSession: SessionDetailsDTO,
  initialMessages: SignalMessageDTO[],
) {
  const [session, setSession] = useState<SessionDetailsDTO>(initialSession);
  const [messages, setMessages] = useState<SignalMessageDTO[]>(initialMessages);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshMessages = useCallback(async () => {
    try {
      const response = await fetch(`/api/sessions/${code}/signal`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = await readJson<{ messages: SignalMessageDTO[] }>(response);
      if (mountedRef.current) setMessages(data.messages);
    } catch {
      // Polling failures are transient; the next interval will retry.
    }
  }, [code]);

  const refreshSession = useCallback(async () => {
    try {
      const response = await fetch(`/api/sessions/${code}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = await readJson<{ session: SessionDetailsDTO }>(response);
      if (mountedRef.current) setSession(data.session);
    } catch {
      // Polling failures are transient.
    }
  }, [code]);

  useEffect(() => {
    void refreshMessages();
    const messageTimer = window.setInterval(() => void refreshMessages(), 1300);
    const sessionTimer = window.setInterval(() => void refreshSession(), 3200);
    return () => {
      window.clearInterval(messageTimer);
      window.clearInterval(sessionTimer);
    };
  }, [refreshMessages, refreshSession]);

  const sendSignal = useCallback(
    async (
      sender: string,
      kind: string,
      payload: SignalMessageDTO["payload"],
    ): Promise<SignalMessageDTO> => {
      const response = await fetch(`/api/sessions/${code}/signal`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sender, kind, payload }),
      });
      const data = await readJson<{
        message?: SignalMessageDTO;
        error?: string;
      }>(response);
      if (!data.message) {
        throw new Error(data.error ?? "信令发送失败");
      }
      if (mountedRef.current) {
        setMessages((current) =>
          current.some((message) => message.id === data.message!.id)
            ? current
            : [...current, data.message!],
        );
      }
      return data.message;
    },
    [code],
  );

  const patchSession = useCallback(
    async (patch: Record<string, unknown>): Promise<SessionDetailsDTO> => {
      const response = await fetch(`/api/sessions/${code}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(patch),
      });
      const data = await readJson<{
        session?: SessionDetailsDTO;
        error?: string;
      }>(response);
      if (!data.session) {
        throw new Error(data.error ?? "会话状态更新失败");
      }
      if (mountedRef.current) setSession(data.session);
      return data.session;
    },
    [code],
  );

  return {
    session,
    setSession,
    messages,
    sendSignal,
    patchSession,
    refreshSession,
  };
}
