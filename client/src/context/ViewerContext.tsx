import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

export type HighlightRange = { start_char: number; end_char: number } | null;

type ViewerState = {
  docId: number | null;
  page: number | null;
  excerpt: string | null;
  highlightRange: HighlightRange;
  /** Page number to use when fetching segment text for highlight (backend segment index + 1). */
  contentPage: number | null;
  open: boolean;
};

type ViewerContextValue = {
  openViewer: (docId: number, page?: number, excerpt?: string, highlightRange?: HighlightRange, contentPage?: number) => void;
  closeViewer: () => void;
  showViewError: () => void;
  viewerState: ViewerState;
  viewErrorOpen: boolean;
  dismissViewError: () => void;
};

const ViewerContext = createContext<ViewerContextValue | null>(null);

export function ViewerProvider({ children }: { children: ReactNode }) {
  const [viewerState, setViewerState] = useState<ViewerState>({
    docId: null,
    page: null,
    excerpt: null,
    highlightRange: null,
    contentPage: null,
    open: false,
  });
  const [viewErrorOpen, setViewErrorOpen] = useState(false);

  const openViewer = useCallback((docId: number, page?: number, excerpt?: string, highlightRange?: HighlightRange, contentPage?: number) => {
    setViewerState({
      docId,
      page: page ?? null,
      excerpt: excerpt ?? null,
      highlightRange: highlightRange ?? null,
      contentPage: contentPage ?? null,
      open: true,
    });
  }, []);

  const closeViewer = useCallback(() => {
    setViewerState((s) => ({ ...s, open: false }));
  }, []);

  const showViewError = useCallback(() => {
    setViewErrorOpen(true);
  }, []);

  const dismissViewError = useCallback(() => {
    setViewErrorOpen(false);
  }, []);

  return (
    <ViewerContext.Provider
      value={{
        openViewer,
        closeViewer,
        showViewError,
        viewerState,
        viewErrorOpen,
        dismissViewError,
      }}
    >
      {children}
    </ViewerContext.Provider>
  );
}

export function useViewer() {
  const ctx = useContext(ViewerContext);
  if (!ctx) throw new Error("useViewer must be used within ViewerProvider");
  return ctx;
}
