import { useState, useRef, useEffect } from "react";
import axios from "axios";

type MessageRole = "user" | "assistant";

interface Message {
  role: MessageRole;
  content: string;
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
      const { data } = await axios.post<{ message?: string }>("/api/chat", {
        message: text,
      });
      const reply = data.message ?? JSON.stringify(data);
      setMessages((prev) => [...prev, { role: "assistant", content: reply }]);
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
            Send a message to start. This chat is a stub; full RAG-backed chat is part of the interview.
          </div>
        )}
        {messages.map((m, i) => (
          <div
            key={i}
            className={`chat-message ${
              m.role === "user" ? "chat-message-user" : "chat-message-assistant"
            }`}
          >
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
