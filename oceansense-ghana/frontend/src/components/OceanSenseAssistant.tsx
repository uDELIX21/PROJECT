import React, { useEffect, useRef, useState } from "react";
import { Bot, Send, Sparkles, X } from "lucide-react";
import { apiFetch } from "../api";

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  mode?: string;
  sources?: string[];
  inScope?: boolean;
}

const STARTER_PROMPTS = [
  "What do 50 years of ocean research show?",
  "Latest readings at Cape Coast",
  "How does low pH affect oysters?",
  "Tell me about Ghana's coastal upwelling",
];

export const OceanSenseAssistant: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [modeLabel, setModeLabel] = useState<string>("offline_grounded");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hello! I'm the OceanSense Ghana assistant. Ask me about Ghana's ocean bodies, marine organisms, water-quality thresholds, or live station readings.",
      sources: ["OceanSense Marine KB"],
    },
  ]);

  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    apiFetch<{ mode: string; llm_configured: boolean }>("/api/assistant/status")
      .then((res) => setModeLabel(res.mode))
      .catch(() => setModeLabel("offline_grounded"));
  }, [open]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open, loading]);

  const sendQuestion = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);

    try {
      const res = await apiFetch<{
        answer: string;
        mode: string;
        in_scope: boolean;
        sources: string[];
      }>("/api/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ question: trimmed }),
      });
      setModeLabel(res.mode);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: "assistant",
          text: res.answer,
          mode: res.mode,
          sources: res.sources,
          inScope: res.in_scope,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: "assistant",
          text: err?.message || "Could not reach the OceanSense assistant right now.",
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const badgeText =
    modeLabel === "hybrid_gemini"
      ? "Hybrid · Gemini"
      : modeLabel === "hybrid_ollama"
      ? "Hybrid · Ollama"
      : "Offline Grounded";

  return (
    <div className="fixed bottom-4 right-4 z-[1100] flex flex-col items-end gap-2">
      {open && (
        <div
          role="dialog"
          aria-label="OceanSense Marine Assistant"
          className="flex h-[min(520px,calc(100vh-5.5rem))] w-[min(390px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 bg-navy-900 px-4 py-3 text-white">
            <div className="flex items-center gap-2 min-w-0">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-600/30 text-teal-300">
                <Bot className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="truncate text-sm font-bold">Ask OceanSense</div>
                <div className="flex items-center gap-1 text-[10px] text-teal-200">
                  <Sparkles className="h-3 w-3" />
                  <span>{badgeText} · Marine &amp; Stations Only</span>
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close OceanSense Assistant"
              className="rounded-lg p-1 text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Messages */}
          <div ref={listRef} aria-live="polite" aria-relevant="additions text" className="flex-1 space-y-3 overflow-y-auto bg-slate-50 p-3.5 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] whitespace-pre-line rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                    m.role === "user"
                      ? "bg-teal-700 text-white"
                      : "border border-slate-200 bg-white text-slate-800 shadow-sm"
                  }`}
                >
                  {m.text}
                </div>
                {m.role === "assistant" && m.sources && m.sources.length > 0 && (
                  <div className="mt-1 flex flex-wrap gap-1 px-1">
                    {m.sources.map((s) => (
                      <span
                        key={s}
                        className="rounded-full bg-slate-200/80 px-2 py-0.5 text-[10px] font-medium text-slate-600"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-start">
                <div className="rounded-2xl border border-slate-200 bg-white px-3.5 py-2 text-slate-500 shadow-sm">
                  Checking observatory data…
                </div>
              </div>
            )}
          </div>

          {/* Starter Prompts */}
          <div className="flex gap-1.5 overflow-x-auto border-t border-slate-200 bg-white px-3 py-2">
            {STARTER_PROMPTS.map((sp) => (
              <button
                key={sp}
                type="button"
                disabled={loading}
                onClick={() => sendQuestion(sp)}
                className="shrink-0 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-medium text-teal-900 hover:bg-teal-100 disabled:opacity-50"
              >
                {sp}
              </button>
            ))}
          </div>

          {/* Input */}
          <form onSubmit={handleSubmit} className="flex items-center gap-2 border-t border-slate-200 bg-white p-2.5">
            <input
              aria-label="Ask the OceanSense assistant"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about ocean bodies, species, or stations..."
              maxLength={500}
              className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-navy-900 text-white hover:bg-teal-700 disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-2 rounded-full bg-navy-900 px-4 py-2.5 text-xs font-bold text-white shadow-lg ring-2 ring-teal-500/40 transition hover:bg-teal-700"
      >
        <Bot className="h-4 w-4 text-teal-300" />
        <span>{open ? "Hide Assistant" : "Ask OceanSense"}</span>
      </button>
    </div>
  );
};
