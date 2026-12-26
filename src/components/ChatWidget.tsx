"use client";

import { useEffect, useRef, useState } from "react";
import { ClinicConfig, DEMO_CLINIC } from "@/lib/clinic-shared";
import { handleMessage, initialBookingState, BookingState } from "@/lib/chat";
import { ChatMessage } from "@/lib/types";

function greetingFor(config: ClinicConfig): ChatMessage[] {
  return [
    {
      role: "assistant",
      content: `Hi! Welcome to ${config.name} in ${config.city}. I'm the assistant here — I can answer questions or book your appointment in under a minute. How can I help?`,
    },
  ];
}

function loadState(key: string): { messages: ChatMessage[]; booking: BookingState } | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function saveState(key: string, messages: ChatMessage[], booking: BookingState) {
  try {
    localStorage.setItem(key, JSON.stringify({ messages, booking }));
  } catch {}
}

function renderText(text: string) {
  const parts = text.split(/(\*\*[^*]+\*\*|https?:\/\/[^\s]+)/g);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return <strong key={i}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("http")) {
      return (
        <a key={i} href={part} target="_blank" rel="noreferrer" className="underline underline-offset-2">
          {part}
        </a>
      );
    }
    return <span key={i}>{part}</span>;
  });
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || "")
    .join("");
}

export default function ChatWidget({
  embedded = false,
  widgetMode = false,
  config = DEMO_CLINIC,
  accentColor,
}: {
  embedded?: boolean;
  widgetMode?: boolean;
  config?: ClinicConfig;
  accentColor?: string;
}) {
  const accent = accentColor && /^#[0-9a-fA-F]{6}$/.test(accentColor) ? accentColor : config.accentColor || "#047857";
  const storageKey = `medspadesk_chat_v2_${config.slug}`;
  const [open, setOpen] = useState(embedded || widgetMode);
  const [messages, setMessages] = useState<ChatMessage[]>(() => greetingFor(config));
  const [booking, setBooking] = useState<BookingState>(initialBookingState);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const saved = loadState(storageKey);
    if (saved?.messages?.length) {
      setMessages(saved.messages);
      setBooking(saved.booking || initialBookingState());
    }
  }, [storageKey]);

  useEffect(() => {
    saveState(storageKey, messages, booking);
  }, [storageKey, messages, booking]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, open]);

  useEffect(() => {
    if (open && !embedded) {
      const t = setTimeout(() => inputRef.current?.focus(), 150);
      return () => clearTimeout(t);
    }
  }, [open, embedded]);

  // Allow the parent iframe host to request closing the floating panel.
  useEffect(() => {
    if (!widgetMode) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data === "medspadesk:close") setOpen(false);
      if (e.data === "medspadesk:open") setOpen(true);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [widgetMode]);

  async function submitLead(lead: NonNullable<ReturnType<typeof handleMessage>["lead"]>) {
    try {
      await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...lead,
          notes: lead.notes || "",
          source: widgetMode ? "embedded-widget" : "website-chat",
          clinicSlug: config.slug,
          transcript: messages,
        }),
      });
    } catch {
      // Network errors are logged server-side; chat still shows confirmation.
    }
  }

  function send(text?: string) {
    const content = (text ?? input).trim();
    if (!content || sending) return;
    const userMsg: ChatMessage = { role: "user", content };
    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput("");
    setSending(true);

    setTimeout(async () => {
      const result = handleMessage(nextMessages, booking, config);
      setBooking(result.state);
      setMessages((prev) => [...prev, { role: "assistant", content: result.reply }]);
      if (result.lead) await submitLead(result.lead);
      setSending(false);
    }, 250);
  }

  function reset() {
    setMessages(greetingFor(config));
    setBooking(initialBookingState());
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  }

  const quickReplies = !booking.active
    ? ["Book an appointment", "See services & pricing", "What are your hours?"]
    : booking.data.service === "" && booking.stepIndex === 0
    ? config.services.slice(0, 4).map((s) => s.name)
    : [];

  const panel = (
    <div
      className={`flex flex-col bg-white text-slate-900 ${
        embedded
          ? "h-[560px] w-full rounded-2xl border border-slate-200 shadow-xl"
          : widgetMode
          ? "h-full w-full rounded-2xl border border-slate-200 shadow-xl"
          : "h-[560px] w-[360px] max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 shadow-2xl"
      }`}
    >
      <div className="flex items-center justify-between rounded-t-2xl px-4 py-3 text-white" style={{ backgroundColor: accent }}>
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/20 text-sm font-bold">
            {initials(config.name) || "MS"}
          </div>
          <div>
            <div className="text-sm font-semibold leading-tight">{config.name}</div>
            <div className="flex items-center gap-1.5 text-[11px] text-white/85">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-300" />
              Online • replies instantly
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={reset} title="Restart chat" className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/></svg>
          </button>
          {!embedded && (
            <button onClick={() => (widgetMode && window.parent !== window ? window.parent.postMessage("medspadesk:close", "*") : setOpen(false))} className="rounded p-1 text-white/80 hover:bg-white/10 hover:text-white" aria-label="Close chat">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
          )}
        </div>
      </div>

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-slate-50 px-3 py-4">
        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                m.role === "user"
                  ? "rounded-br-md text-white"
                  : "rounded-bl-md border border-slate-200 bg-white text-slate-800 shadow-sm"
              }`}
              style={m.role === "user" ? { backgroundColor: accent } : undefined}
            >
              {renderText(m.content)}
            </div>
          </div>
        ))}
        {sending && (
          <div className="flex justify-start">
            <div className="rounded-2xl rounded-bl-md border border-slate-200 bg-white px-4 py-3 shadow-sm">
              <span className="inline-flex gap-1">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 [animation-delay:300ms]" />
              </span>
            </div>
          </div>
        )}
      </div>

      {quickReplies.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-slate-100 bg-slate-50 px-3 py-2">
          {quickReplies.map((q) => (
            <button
              key={q}
              onClick={() => send(q)}
              className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
            >
              {q}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-b-2xl border-t border-slate-200 bg-white p-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a message..."
            className="flex-1 rounded-full border border-slate-300 px-4 py-2.5 text-[13px] text-slate-900 placeholder:text-slate-400 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
          />
          <button
            type="submit"
            disabled={!input.trim() || sending}
            className="flex h-10 w-10 items-center justify-center rounded-full text-white transition hover:opacity-90 disabled:opacity-40"
            style={{ backgroundColor: accent }}
            aria-label="Send"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
          </button>
        </form>
        <p className="mt-2 text-center text-[10px] text-slate-400">
          Powered by <span className="font-medium text-slate-500">MedspaDesk</span> • instant lead capture
        </p>
      </div>
    </div>
  );

  if (embedded || widgetMode) return panel;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col items-end gap-3">
      {open && panel}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="group relative flex items-center gap-3 rounded-full px-5 py-3.5 text-white shadow-lg transition hover:shadow-xl"
          style={{ backgroundColor: accent }}
        >
          <span className="absolute -top-1 -right-1 flex h-4 w-4">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
            <span className="relative inline-flex h-4 w-4 rounded-full bg-rose-500" />
          </span>
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span className="text-sm font-semibold">Chat with us</span>
        </button>
      )}
    </div>
  );
}
