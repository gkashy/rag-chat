import { useState, useRef, useEffect } from "react";
import axios from "axios";

type MessageRole = "user" | "assistant";

interface Message {
  role: MessageRole;
  content: string;
  strategy?: "none" | "keyword" | "semantic" | "hybrid";
}

export function ChatPage() {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const handleSend = async () => {
    const text = message.trim();
    if (!text) return;
    setError(null);
    setMessage("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setLoading(true);
    try {
      const { data } = await axios.post<{ message?: string; strategy?: string }>("/api/chat", {
        message: text,
      });
      const reply = data.message ?? JSON.stringify(data);
      const strategy = data.strategy as Message["strategy"];
      setMessages((prev) => [...prev, { role: "assistant", content: reply, strategy }]);
    } catch (err) {
      const errMsg = err instanceof Error ? err.message : "Request failed";
      setError(errMsg);
      setMessages((prev) => [
        ...prev,
        { role: "assistant", content: `Error: ${errMsg}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex flex-col flex-1 min-h-0">
      <div className="chat-messages">
        {messages.length === 0 && (
          <div
            className="py-12 text-center text-sm"
            style={{ color: "var(--color-ink-faint)" }}
          >
            Ask a question about your uploaded documents. The system will choose the best search strategy automatically.
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`chat-message ${
              m.role === "user" ? "chat-message-user" : "chat-message-assistant"
            }`}
          >
            {m.role === "assistant" && m.strategy && (
              <span
                className="inline-block mb-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
                style={{
                  backgroundColor:
                    m.strategy === "none"
                      ? "var(--color-border, #e5e7eb)"
                      : m.strategy === "keyword"
                        ? "var(--color-warn-bg, #fef3c7)"
                        : m.strategy === "hybrid"
                          ? "var(--color-accent-bg, #dbeafe)"
                          : "var(--color-success-bg, #d1fae5)",
                  color:
                    m.strategy === "none"
                      ? "var(--color-ink-faint, #6b7280)"
                      : m.strategy === "keyword"
                        ? "var(--color-warn, #92400e)"
                        : m.strategy === "hybrid"
                          ? "var(--color-accent, #1e40af)"
                          : "var(--color-success, #065f46)",
                }}
              >
                {m.strategy === "none"
                  ? "Direct (No Retrieval)"
                  : m.strategy === "keyword"
                    ? "Lexical Search"
                    : m.strategy === "hybrid"
                      ? "Hybrid (Lexical + Semantic)"
                      : "Semantic Search"}
              </span>
            )}
            <div className="chat-message-inner">{m.content}</div>
          </div>
        ))}
        {loading && (
          <div className="chat-message chat-message-assistant">
            <div className="chat-message-inner" style={{ color: "var(--color-ink-faint)" }}>
              …
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {error && (
        <div
          className="px-0 py-2 text-sm"
          style={{ color: "var(--color-danger)" }}
        >
          {error}
        </div>
      )}

      <div className="chat-input-wrap">
        <div className="chat-input-inner">
          <input
            type="text"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            placeholder="Message KnowledgeSync…"
            disabled={loading}
          />
          <button
            type="button"
            onClick={handleSend}
            disabled={loading || !message.trim()}
            className="shrink-0 rounded-[var(--radius-md)] bg-[var(--color-ink)] px-5 py-3 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        </div>
      </div>
    </div>
  );
}
