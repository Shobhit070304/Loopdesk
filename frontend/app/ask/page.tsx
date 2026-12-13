"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DashboardLayout, useAuth } from "../components";

type SourceRef = { filename: string; chunk_id?: number };
type Message = {
  id?: number;
  role: "user" | "assistant";
  content: string;
  source?: string;
  cache_tier?: string;
  sources?: SourceRef[];
  feedback?: number | null;
  latency_ms?: number;
  model?: string;
};
type ConversationSummary = {
  id: string;
  title: string;
  updated_at?: string | null;
  messages?: Message[];
  loaded?: boolean;
};

const SUGGESTED_PROMPTS = [
  "What is our standard return and refund window?",
  "How are shipping damages and claims handled?",
  "Explain policy exceptions for custom orders",
];

function formatErrorDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((err) => (typeof err === "object" && err && "msg" in err ? String((err as { msg: unknown }).msg) : JSON.stringify(err)))
      .join("; ");
  }
  if (detail && typeof detail === "object") {
    if ("msg" in detail) return String((detail as { msg: unknown }).msg);
    if ("detail" in detail) return formatErrorDetail((detail as { detail: unknown }).detail, fallback);
    return JSON.stringify(detail);
  }
  return fallback;
}

export default function AskPage() {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [categories, setCategories] = useState<string[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState("");
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const tempCounterRef = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const bottom = useRef<HTMLDivElement>(null);

  function copyAnswer(text: string, idx: number) {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex(null), 2000);
    }
  }

  const activeConversation = useMemo(
    () => conversations.find((c) => c.id === activeId) || null,
    [conversations, activeId]
  );
  const messages = useMemo(() => activeConversation?.messages || [], [activeConversation]);

  useEffect(() => {
    if (!user?.sub) return;
    let active = true;
    (async () => {
      try {
        const [convRes, docRes] = await Promise.all([
          fetch("/api/backend/copilot/conversations?limit=40", { cache: "no-store" }),
          fetch("/api/backend/documents?limit=1", { cache: "no-store" }),
        ]);
        if (!active) return;
        if (convRes.ok) {
          const rows = (await convRes.json()) as ConversationSummary[];
          setConversations(Array.isArray(rows) ? rows : []);
        }
        if (docRes.ok) {
          const docData = await docRes.json();
          if (Array.isArray(docData.categories)) {
            setCategories(docData.categories);
          }
        }
      } catch {
        // ignore initial fetch error cleanly
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => { active = false; };
  }, [user?.sub]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages, busy, streaming]);

  const selectConversation = useCallback(async (convId: string) => {
    setActiveId(convId);
    setError("");
    const target = conversations.find((c) => c.id === convId);
    if (target?.loaded) return;

    try {
      const res = await fetch(`/api/backend/copilot/conversations/${encodeURIComponent(convId)}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setConversations((prev) =>
        prev.map((c) => (c.id === convId ? { ...c, messages: data.messages || [], loaded: true } : c))
      );
    } catch {
      // ignore load failure
    }
  }, [conversations]);

  function startNewChat() {
    setActiveId(null);
    setPrompt("");
    setError("");
    input.current?.focus();
  }

  async function deleteConversation(id: string, e: React.MouseEvent) {
    e.stopPropagation();
    try {
      await fetch(`/api/backend/copilot/conversations/${encodeURIComponent(id)}`, { method: "DELETE" });
    } catch {
      // remove locally either way
    }
    setConversations((current) => current.filter((c) => c.id !== id));
    if (activeId === id) {
      setActiveId(null);
      setPrompt("");
      setError("");
    }
  }

  async function clearAllConversations() {
    if (!window.confirm("Clear all saved Policy Copilot conversations for this workspace?")) return;
    try {
      await fetch("/api/backend/copilot/conversations", { method: "DELETE" });
    } catch {
      // ignore
    }
    setConversations([]);
    setActiveId(null);
    setPrompt("");
    setError("");
  }

  async function sendFeedback(msgId: number | undefined, nextValue: -1 | 1, convId: string | null, msgIndex: number) {
    if (!msgId || !convId) return;
    const currentMsg = messages[msgIndex];
    const finalValue: -1 | 0 | 1 = currentMsg?.feedback === nextValue ? 0 : nextValue;

    setConversations((prev) =>
      prev.map((c) =>
        c.id === convId
          ? {
              ...c,
              messages: (c.messages || []).map((m, idx) =>
                idx === msgIndex ? { ...m, feedback: finalValue === 0 ? null : finalValue } : m
              ),
            }
          : c
      )
    );

    try {
      await fetch(`/api/backend/copilot/messages/${msgId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedback: finalValue }),
      });
    } catch {
      // ignore transient error
    }
  }

  async function sendMessage(value = prompt) {
    const query = value.trim();
    if (!query || busy) return;
    if (query.length > 1000) {
      setError("Inquiries must be 1,000 characters or fewer.");
      return;
    }

    const priorHistory = messages.slice(-8).map((m) => ({ role: m.role, content: m.content }));
    let localConvId = activeId;
    tempCounterRef.current += 1;
    const tempId = `temp-${tempCounterRef.current}`;

    if (!localConvId) {
      localConvId = tempId;
      const title = query.slice(0, 48) + (query.length > 48 ? "…" : "");
      setConversations((current) => [
        { id: tempId, title, loaded: true, messages: [{ role: "user", content: query }] },
        ...current,
      ]);
      setActiveId(tempId);
    } else {
      setConversations((current) =>
        current.map((c) =>
          c.id === localConvId
            ? { ...c, loaded: true, messages: [...(c.messages || []), { role: "user", content: query }] }
            : c
        )
      );
    }

    setPrompt("");
    setBusy(true);
    setStreaming(true);
    setError("");

    try {
      const response = await fetch("/api/backend/ask/stream", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          query,
          question: query,
          history: priorHistory,
          conversation_id: localConvId.startsWith("temp-") ? undefined : localConvId,
          category: selectedCategory === "All" ? undefined : selectedCategory,
        }),
      });

      const contentType = response.headers.get("content-type") || "";
      if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(formatErrorDetail(errData?.detail, "The assistant could not retrieve policy answers right now."));
      }

      // If non-streaming JSON returned unexpectedly, handle cleanly
      if (!contentType.includes("text/event-stream") || !response.body) {
        const data = await response.json();
        const serverConvId = data.conversation_id || localConvId;
        setConversations((current) =>
          current.map((c) =>
            c.id === localConvId
              ? {
                  ...c,
                  id: serverConvId,
                  messages: [
                    ...(c.messages || []),
                    {
                      id: data.assistant_message_id,
                      role: "assistant",
                      content: data.answer,
                      source: data.source,
                      sources: data.sources,
                    },
                  ],
                }
              : c
          )
        );
        setActiveId(serverConvId);
        return;
      }

      // Append an empty assistant message placeholder and stream tokens into it
      let activeStreamId = localConvId;
      setConversations((current) =>
        current.map((c) =>
          c.id === activeStreamId
            ? { ...c, messages: [...(c.messages || []), { role: "assistant", content: "" }] }
            : c
        )
      );

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      const applyAssistantUpdate = (targetId: string, updater: (msg: Message) => Message, newConvId?: string) => {
        setConversations((current) =>
          current.map((c) => {
            if (c.id !== targetId) return c;
            const msgs = [...(c.messages || [])];
            const lastIdx = msgs.length - 1;
            if (lastIdx >= 0 && msgs[lastIdx].role === "assistant") {
              msgs[lastIdx] = updater(msgs[lastIdx]);
            }
            return { ...c, id: newConvId || c.id, messages: msgs };
          })
        );
      };

      while (true) {
        const { value: chunkValue, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(chunkValue, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() || "";

        for (const rawEvent of events) {
          const lines = rawEvent.split("\n");
          let eventName = "message";
          const dataLines: string[] = [];
          for (const line of lines) {
            if (line.startsWith("event:")) eventName = line.slice(6).trim();
            else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
          }
          if (dataLines.length === 0) continue;
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(dataLines.join("\n"));
          } catch {
            continue;
          }

          if (eventName === "meta") {
            const serverConvId = typeof parsed.conversation_id === "string" ? parsed.conversation_id : undefined;
            applyAssistantUpdate(
              activeStreamId,
              (m) => ({
                ...m,
                source: typeof parsed.source === "string" ? parsed.source : m.source,
                cache_tier: typeof parsed.cache_tier === "string" ? parsed.cache_tier : m.cache_tier,
                sources: Array.isArray(parsed.sources) ? (parsed.sources as SourceRef[]) : m.sources,
              }),
              serverConvId
            );
            if (serverConvId && serverConvId !== activeStreamId) {
              activeStreamId = serverConvId;
              setActiveId(serverConvId);
            }
          } else if (eventName === "delta") {
            const deltaText = typeof parsed.text === "string" ? parsed.text : "";
            if (deltaText) {
              applyAssistantUpdate(activeStreamId, (m) => ({ ...m, content: m.content + deltaText }));
            }
          } else if (eventName === "done") {
            const serverConvId = typeof parsed.conversation_id === "string" ? parsed.conversation_id : undefined;
            applyAssistantUpdate(
              activeStreamId,
              (m) => ({
                ...m,
                id: typeof parsed.assistant_message_id === "number" ? parsed.assistant_message_id : m.id,
                latency_ms: typeof parsed.latency_ms === "number" ? parsed.latency_ms : m.latency_ms,
                model: typeof parsed.model === "string" ? parsed.model : m.model,
              }),
              serverConvId
            );
            if (serverConvId && serverConvId !== activeStreamId) {
              activeStreamId = serverConvId;
              setActiveId(serverConvId);
            }
          } else if (eventName === "error") {
            throw new Error(typeof parsed.detail === "string" ? parsed.detail : "Streaming failed.");
          }
        }
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The assistant could not answer right now.");
    } finally {
      setBusy(false);
      setStreaming(false);
      input.current?.focus();
    }
  }

  return (
    <DashboardLayout
      active="ask"
      title="Policy Copilot"
      flush={true}
    >
      <div className="copilot-container">
        {/* ── Left Sidebar History ──────────────────────────────────── */}
        <aside className="copilot-sidebar">
          <button className="copilot-new-chat-btn" onClick={startNewChat}>
            + New Conversation
          </button>

          <div className="copilot-history-header">
            <span>Saved Chats</span>
            {conversations.length > 0 && (
              <button type="button" onClick={() => void clearAllConversations()} className="copilot-clear-btn">
                Clear all
              </button>
            )}
          </div>

          <div className="copilot-history-list">
            {loadingHistory ? (
              <div style={{ padding: "16px 10px", fontSize: "12px", color: "var(--text-muted)", textAlign: "center" }}>
                Loading chats…
              </div>
            ) : conversations.length === 0 ? (
              <div style={{ padding: "16px 10px", fontSize: "12px", color: "var(--text-muted)", textAlign: "center" }}>
                No saved chats yet
              </div>
            ) : (
              conversations.map((conv) => (
                <div
                  key={conv.id}
                  className={`copilot-history-item ${conv.id === activeId ? "active" : ""}`}
                  onClick={() => void selectConversation(conv.id)}
                >
                  <span className="copilot-item-title">{conv.title}</span>
                  <button
                    type="button"
                    className="copilot-item-delete"
                    onClick={(e) => void deleteConversation(conv.id, e)}
                    title="Delete chat"
                  >
                    ×
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="copilot-sidebar-footer">
            <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#34d399", display: "inline-block" }} />
            <span>Synced to Cloud DB · 768-dim pgvector</span>
          </div>
        </aside>

        {/* ── Main Chat Area ────────────────────────────────────────── */}
        <main className="copilot-main">
          {categories.length > 1 && (
            <div style={{ padding: "10px 24px", borderBottom: "1px solid var(--border-subtle)", display: "flex", alignItems: "center", justifyContent: "space-between", gap: "12px", background: "rgba(10,12,20,0.65)" }}>
              <span style={{ fontSize: "11.5px", color: "var(--text-muted)" }}>
                Knowledge scope:
              </span>
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                aria-label="Filter Policy Copilot by document category"
                style={{ padding: "5px 10px", fontSize: "12px", borderRadius: "8px" }}
              >
                <option value="All">All Policy Categories</option>
                {categories.map((cat) => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="copilot-empty-state">
              <div className="copilot-welcome-badge">
                <span style={{ width: "6px", height: "6px", borderRadius: "50%", background: "#6366f1" }} />
                <span>POLICY COPILOT · STREAMING + MULTI-TURN MEMORY</span>
              </div>
              <h2 className="copilot-welcome-title">How can I assist your operations?</h2>
              <p className="copilot-welcome-desc">
                Ask questions or follow-ups about your uploaded playbooks, customer terms, or warranty guidelines. Every answer is grounded directly in document passages.
              </p>

              {/* Suggested Prompt Chips */}
              <div className="copilot-prompt-chips">
                {SUGGESTED_PROMPTS.map((sample) => (
                  <button key={sample} type="button" className="copilot-chip" onClick={() => void sendMessage(sample)}>
                    <span>💬</span>
                    <span>{sample}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="copilot-chat-thread">
              {messages.map((message, index) => (
                <div key={`${activeId}-${index}`} className={`copilot-message-row ${message.role}`}>
                  <div className="copilot-avatar">{message.role === "user" ? "You" : "LD"}</div>
                  <div className="copilot-message-bubble">
                    <div className="copilot-message-sender" style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <span>{message.role === "user" ? "Operator" : "Loopdesk Copilot"}</span>
                      {message.role === "assistant" && message.cache_tier && message.cache_tier !== "miss" && message.cache_tier !== "empty" && (
                        <span style={{ fontSize: "10px", padding: "1px 6px", borderRadius: "99px", background: "rgba(16,185,129,0.14)", color: "#34d399", fontFamily: "var(--font-mono)" }}>
                          {message.cache_tier.toUpperCase()} CACHE
                        </span>
                      )}
                      {message.role === "assistant" && typeof message.latency_ms === "number" && (
                        <span style={{ fontSize: "10px", color: "var(--text-muted)", fontFamily: "var(--font-mono)" }}>
                          {Math.round(message.latency_ms)}ms
                        </span>
                      )}
                    </div>
                    {message.role === "assistant" ? (
                      message.content ? (
                        <MarkdownContent markdown={message.content} />
                      ) : (
                        <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Searching knowledge passages…</span>
                      )
                    ) : (
                      <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{message.content}</p>
                    )}

                    {message.role === "assistant" && message.sources && message.sources.length > 0 && (
                      <div className="copilot-citations">
                        <span style={{ fontSize: "11px", fontWeight: 700, color: "var(--text-muted)", textTransform: "uppercase" }}>
                          Cited Sources:
                        </span>
                        <div className="copilot-citation-tags">
                          {message.sources.map((src, i) => (
                            <span key={i} className="copilot-citation-pill">
                              📄 {src.filename} {src.chunk_id ? `(#${src.chunk_id})` : ""}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}

                    {message.role === "assistant" && message.content && (
                      <div style={{ marginTop: "10px", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "8px" }}>
                        <div style={{ display: "flex", gap: "6px", alignItems: "center" }}>
                          {message.id && (
                            <>
                              <button
                                type="button"
                                onClick={() => void sendFeedback(message.id, 1, activeId, index)}
                                title="Mark answer helpful"
                                style={{
                                  fontSize: "11px",
                                  background: message.feedback === 1 ? "rgba(16,185,129,0.18)" : "rgba(255,255,255,0.04)",
                                  border: `1px solid ${message.feedback === 1 ? "rgba(16,185,129,0.4)" : "var(--border-subtle)"}`,
                                  borderRadius: "6px",
                                  padding: "3px 8px",
                                  color: message.feedback === 1 ? "#34d399" : "var(--text-secondary)",
                                  cursor: "pointer",
                                }}
                              >
                                👍
                              </button>
                              <button
                                type="button"
                                onClick={() => void sendFeedback(message.id, -1, activeId, index)}
                                title="Flag inaccurate or unhelpful answer"
                                style={{
                                  fontSize: "11px",
                                  background: message.feedback === -1 ? "rgba(244,63,94,0.18)" : "rgba(255,255,255,0.04)",
                                  border: `1px solid ${message.feedback === -1 ? "rgba(244,63,94,0.4)" : "var(--border-subtle)"}`,
                                  borderRadius: "6px",
                                  padding: "3px 8px",
                                  color: message.feedback === -1 ? "#fb7185" : "var(--text-secondary)",
                                  cursor: "pointer",
                                }}
                              >
                                👎
                              </button>
                            </>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => copyAnswer(message.content, index)}
                          style={{
                            fontSize: "11px",
                            background: "rgba(255, 255, 255, 0.04)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "6px",
                            padding: "3px 8px",
                            color: copiedIndex === index ? "var(--accent-emerald)" : "var(--text-secondary)",
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            transition: "all 0.15s ease",
                          }}
                          title="Copy response to clipboard"
                        >
                          {copiedIndex === index ? "Copied" : "Copy answer"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {busy && !streaming && (
                <div className="copilot-message-row assistant">
                  <div className="copilot-avatar">LD</div>
                  <div className="copilot-message-bubble" style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                    <span style={{ width: "14px", height: "14px", border: "2px solid rgba(99,102,241,0.2)", borderTopColor: "#6366f1", borderRadius: "50%", animation: "spin 0.7s linear infinite" }} />
                    <span style={{ fontSize: "13px", color: "var(--text-secondary)" }}>Searching knowledge passages & formulating answer…</span>
                  </div>
                </div>
              )}

              {error && <div className="inline-error">{error}</div>}
              <div ref={bottom} />
            </div>
          )}

          {/* ── Input Composer ────────────────────────────────────────── */}
          <div className="copilot-composer-container">
            <form
              className="copilot-composer-box"
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage();
              }}
            >
              <textarea
                ref={input}
                rows={1}
                maxLength={1000}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage();
                  }
                }}
                placeholder="Ask a question or follow-up about refund rules, warranties, policies…"
                disabled={busy}
              />
              <button
                type="submit"
                disabled={busy || !prompt.trim()}
                className="copilot-send-button"
                title="Send inquiry (Enter)"
              >
                ↑
              </button>
            </form>
            <div className="copilot-footer-note">
              <span>🔒 100% Policy Grounded</span>
              <span>•</span>
              <span>Groq + Gemini Fallback · Dual-Tier Cache</span>
            </div>
          </div>
        </main>
      </div>
    </DashboardLayout>
  );
}

function MarkdownContent({ markdown }: { markdown: string }) {
  const lines = markdown.replaceAll("\r\n", "\n").split("\n");
  const blocks: ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) {
      index += 1;
      continue;
    }

    if (line.startsWith("```")) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith("```")) {
        codeLines.push(lines[index++]);
      }
      index += 1;
      blocks.push(
        <pre key={`code-${index}`} style={{ background: "#080910", padding: "12px 16px", borderRadius: "8px", overflowX: "auto", border: "1px solid var(--border-subtle)", fontSize: "12.5px" }}>
          <code>{codeLines.join("\n")}</code>
        </pre>
      );
      continue;
    }

    const listMatch = line.match(/^\s*([-*+]\s+|\d+[.)]\s+)/);
    if (listMatch) {
      const ordered = /^\d/.test(listMatch[1]);
      const listItems: ReactNode[] = [];
      while (index < lines.length) {
        const item = lines[index].match(/^\s*([-*+]\s+|\d+[.)]\s+)(.+)$/);
        if (!item || /^\d/.test(item[1]) !== ordered) break;
        listItems.push(<li key={`item-${index}`}>{renderInline(item[2])}</li>);
        index += 1;
      }
      blocks.push(ordered ? <ol key={`list-${index}`} style={{ paddingLeft: "20px", margin: "8px 0" }}>{listItems}</ol> : <ul key={`list-${index}`} style={{ paddingLeft: "20px", margin: "8px 0" }}>{listItems}</ul>);
      continue;
    }

    const paragraph = [line];
    index += 1;
    while (index < lines.length && lines[index].trim() && !/^(#{1,6})\s|^\s*>|^\s*([-*+]\s+|\d+[.)]\s+)|^\s*(```+)/.test(lines[index])) {
      paragraph.push(lines[index++]);
    }
    blocks.push(
      <p key={`p-${index}`} style={{ margin: "0 0 10px", lineHeight: 1.65 }}>
        {paragraph.map((text, row) => (
          <span key={row}>{row > 0 && <br />}{renderInline(text)}</span>
        ))}
      </p>
    );
  }
  return <div>{blocks}</div>;
}

function renderInline(text: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`)/g;
  return text.split(pattern).filter(Boolean).map((part, index) => {
    if ((part.startsWith("**") && part.endsWith("**")) || (part.startsWith("__") && part.endsWith("__"))) {
      return <strong key={index} style={{ color: "#ffffff" }}>{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return <code key={index} style={{ background: "rgba(255,255,255,0.06)", padding: "2px 6px", borderRadius: "4px", color: "#a5b4fc", fontSize: "0.9em" }}>{part.slice(1, -1)}</code>;
    }
    return part;
  });
}
