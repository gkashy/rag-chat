import { Routes, Route, NavLink, Navigate } from "react-router-dom";
import { FileText, Search, MessageCircle } from "lucide-react";
import { ViewerProvider, useViewer } from "./context/ViewerContext";
import { DocumentViewer } from "./components/DocumentViewer";
import { DocumentsPage } from "./pages/DocumentsPage";
import { RagQueryPage } from "./pages/RagQueryPage";
import { ChatPage } from "./pages/ChatPage";

function AppContent() {
  const { viewerState, closeViewer, viewErrorOpen, dismissViewError } = useViewer();

  return (
    <div
      className="min-h-screen"
      style={{ backgroundColor: "var(--color-canvas)", color: "var(--color-ink)" }}
    >
      <aside className="app-sidebar">
        <div className="app-sidebar-brand">KnowledgeSync</div>
        <nav className="app-sidebar-nav">
          <NavLink
            to="/documents"
            className={({ isActive }) =>
              `app-sidebar-link ${isActive ? "active" : ""}`
            }
          >
            <FileText size={18} strokeWidth={1.9} />
            <span className="app-sidebar-link-text">Documents</span>
          </NavLink>
          <NavLink
            to="/rag"
            className={({ isActive }) =>
              `app-sidebar-link ${isActive ? "active" : ""}`
            }
          >
            <Search size={18} strokeWidth={1.9} />
            <span className="app-sidebar-link-text">RAG Query</span>
          </NavLink>
          <NavLink
            to="/chat"
            className={({ isActive }) =>
              `app-sidebar-link ${isActive ? "active" : ""}`
            }
          >
            <MessageCircle size={18} strokeWidth={1.9} />
            <span className="app-sidebar-link-text">Chat</span>
          </NavLink>
        </nav>
      </aside>

      <main className="app-main">
        <div className="app-content">
          <Routes>
            <Route path="/" element={<Navigate to="/documents" replace />} />
            <Route path="documents" element={<DocumentsPage />} />
            <Route path="rag" element={<RagQueryPage />} />
            <Route path="chat" element={<ChatPage />} />
          </Routes>
        </div>
      </main>

      {viewerState.open && viewerState.docId != null && (
        <DocumentViewer
          docId={viewerState.docId}
          initialPage={viewerState.page}
          excerpt={viewerState.excerpt}
          highlightRange={viewerState.highlightRange}
          contentPage={viewerState.contentPage}
          onClose={closeViewer}
        />
      )}

      {viewErrorOpen && (
        <div className="view-error-overlay" onClick={dismissViewError} role="presentation">
          <div className="view-error-modal" onClick={(e) => e.stopPropagation()}>
            <p>Failed to open document.</p>
            <button type="button" onClick={dismissViewError}>
              OK
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ViewerProvider>
      <AppContent />
    </ViewerProvider>
  );
}
