"use client";

import { MessagesSquare, Send } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button, Input } from "@/components/ui";
import type { SignalMessageDTO } from "@/lib/session-types";
import { cn, formatDateTime } from "@/lib/utils";

export default function SessionChat({
  messages,
  currentSender,
  onSend,
  disabled,
  title = "协助对话",
}: {
  messages: SignalMessageDTO[];
  currentSender: "admin" | "guest";
  onSend: (text: string) => Promise<void>;
  disabled?: boolean;
  title?: string;
}) {
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const chatMessages = messages.filter((message) => message.kind === "chat");

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [chatMessages.length]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const text = value.trim();
    if (!text || sending || disabled) return;
    setSending(true);
    try {
      await onSend(text);
      setValue("");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
        <MessagesSquare className="h-5 w-5 text-brand-600" />
        <h3 className="font-black text-slate-950">{title}</h3>
        <span className="ml-auto rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-500">
          {chatMessages.length}
        </span>
      </div>

      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50/55 px-4 py-4">
        {chatMessages.length === 0 && (
          <div className="grid h-full min-h-[180px] place-items-center rounded-2xl border border-dashed border-slate-300 bg-white/60 p-6 text-center">
            <div>
              <MessagesSquare className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-2 text-sm font-bold text-slate-600">还没有消息</p>
              <p className="mt-1 text-xs leading-5 text-slate-400">
                可以发送安装要求、操作确认或让老师描述屏幕上的提示。
              </p>
            </div>
          </div>
        )}
        {chatMessages.map((message) => {
          const own = message.sender === currentSender;
          return (
            <div key={message.id} className={cn("flex", own ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[86%] rounded-3xl px-4 py-2.5 text-sm leading-6 shadow-sm",
                  own
                    ? "rounded-br-md bg-brand-600 text-white"
                    : "rounded-bl-md border border-slate-200/80 bg-white text-slate-800",
                )}
              >
                <p className="whitespace-pre-wrap break-words">{message.payload.text ?? ""}</p>
                <p className={cn("mt-1 text-[10px]", own ? "text-blue-100/80" : "text-slate-400")}>
                  {message.sender === "admin" ? "管理员" : message.sender === "guest" ? "来访者" : "系统"} ·{" "}
                  {formatDateTime(message.createdAt, { hour: "2-digit", minute: "2-digit" })}
                </p>
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={submit} className="flex items-center gap-2 border-t border-slate-100 p-3">
        <Input
          value={value}
          onChange={(event) => setValue(event.target.value)}
          placeholder={disabled ? "会话已结束" : "输入消息，Enter 发送"}
          disabled={disabled || sending}
          className="h-10 flex-1"
        />
        <Button type="submit" size="icon" disabled={disabled || sending || !value.trim()} aria-label="发送消息">
          <Send className="h-4.5 w-4.5" />
        </Button>
      </form>
    </div>
  );
}
