"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DashboardLayout } from "../components";

type UploadResult = { filename: string; message: string; chunks_count: number; status?: string };
type KnowledgeDocument = {
  id: string;
  filename: string;
  content_type: string;
  size_bytes: number | null;
  chunk_count: number;
  status?: string;
  version?: number;
  category?: string;
  error_message?: string | null;
  created_at: string | null;
  updated_at?: string | null;
};

type IngestMode = "file" | "text" | "url";
const DEFAULT_CATEGORIES = ["General", "Returns & Refunds", "Billing", "Warranty", "Security", "SOP"];
const CHUNK_PAGE_SIZE = 50;

function formatDetail(detail: unknown, fallback: string): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail.map((err) => (typeof err === "object" && err && "msg" in err ? String((err as { msg?: unknown }).msg ?? JSON.stringify(err)) : JSON.stringify(err))).join("; ");
  }
  if (detail && typeof detail === "object") return JSON.stringify(detail);
  return fallback;
}

export default function DocumentsPage() {
  const [ingestMode, setIngestMode] = useState<IngestMode>("file");
  const [file, setFile] = useState<File | null>(null);
  const [category, setCategory] = useState("General");
  const [textTitle, setTextTitle] = useState("");
  const [textContent, setTextContent] = useState("");
  const [importUrl, setImportUrl] = useState("");
  const [urlTitle, setUrlTitle] = useState("");

  const [busy, setBusy] = useState(false);
  const [reuploadingId, setReuploadingId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [result, setResult] = useState<UploadResult | null>(null);
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [maxDocuments, setMaxDocuments] = useState(100);
  const [loadingDocuments, setLoadingDocuments] = useState(true);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");

  const [viewingDoc, setViewingDoc] = useState<KnowledgeDocument | null>(null);
  const [docChunks, setDocChunks] = useState<Array<{ id: number; content: string }>>([]);
  const [chunkSearch, setChunkSearch] = useState("");
  const [chunkOffset, setChunkOffset] = useState(0);
  const [totalChunksCount, setTotalChunksCount] = useState(0);
  const [loadingChunks, setLoadingChunks] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const reuploadInputRef = useRef<HTMLInputElement>(null);
  const reuploadTargetIdRef = useRef<string | null>(null);

  const nonLegacyDocs = documents.filter((item) => item.id !== "legacy");
  const isLimitReached = maxDocuments > 0 && nonLegacyDocs.length >= maxDocuments;
  const hasProcessing = documents.some((d) => d.status === "processing");

  const totalChunks = useMemo(
    () => documents.reduce((acc, doc) => acc + (doc.chunk_count || 0), 0),
    [documents]
  );
  const totalBytes = useMemo(
    () => documents.reduce((acc, doc) => acc + (doc.size_bytes || 0), 0),
    [documents]
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(["All"]);
    documents.forEach((doc) => {
      if (doc.category) set.add(doc.category);
    });
    return Array.from(set);
  }, [documents]);

  const filteredDocuments = documents.filter((doc) => {
    const matchesSearch = doc.filename.toLowerCase().includes(searchTerm.toLowerCase().trim());
    const matchesCat = categoryFilter === "All" || (doc.category || "General") === categoryFilter;
    return matchesSearch && matchesCat;
  });

  const fetchDocuments = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoadingDocuments(true);
    try {
      const response = await fetch("/api/backend/documents?limit=100", { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(formatDetail(data.detail, "Could not load your documents."));
      setDocuments(data.documents || []);
      if (typeof data.max_documents === "number" && data.max_documents > 0) {
        setMaxDocuments(data.max_documents);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load your documents.");
    } finally {
      setLoadingDocuments(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const response = await fetch("/api/backend/documents?limit=100", { cache: "no-store" });
        const data = await response.json();
        if (!active) return;
        if (!response.ok) throw new Error(formatDetail(data.detail, "Could not load your documents."));
        setDocuments(data.documents || []);
        if (typeof data.max_documents === "number" && data.max_documents > 0) {
          setMaxDocuments(data.max_documents);
        }
      } catch (reason) {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load your documents.");
      } finally {
        if (active) setLoadingDocuments(false);
      }
    })();
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!hasProcessing) return;
    const timer = window.setInterval(() => {
      void fetchDocuments(false);
    }, 2000);
    return () => window.clearInterval(timer);
  }, [hasProcessing, fetchDocuments]);

  async function submitIngest() {
    if (busy || isLimitReached) return;
    setError("");
    setResult(null);

    if (ingestMode === "file") {
      if (!file) return;
      if (file.size > 15 * 1024 * 1024) {
        setError("Files must be 15 MB or smaller.");
        return;
      }
      setBusy(true);
      const body = new FormData();
      body.append("file", file);
      body.append("category", category);
      try {
        const response = await fetch("/api/backend/ingest/file", { method: "POST", body });
        const data = await response.json();
        if (!response.ok) throw new Error(formatDetail(data.detail, "The document could not be uploaded."));
        setResult(data as UploadResult);
        setFile(null);
        if (fileInputRef.current) fileInputRef.current.value = "";
        await fetchDocuments(false);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "The document could not be uploaded.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (ingestMode === "text") {
      if (!textTitle.trim() || textContent.trim().length < 10) {
        setError("Provide a title and at least 10 characters of policy content.");
        return;
      }
      setBusy(true);
      try {
        const response = await fetch("/api/backend/ingest/text", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title: textTitle.trim(), content: textContent.trim(), category }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(formatDetail(data.detail, "Could not index pasted text."));
        setResult(data as UploadResult);
        setTextTitle("");
        setTextContent("");
        await fetchDocuments(false);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not index pasted text.");
      } finally {
        setBusy(false);
      }
      return;
    }

    if (ingestMode === "url") {
      if (!importUrl.trim()) {
        setError("Enter a valid public URL to import.");
        return;
      }
      setBusy(true);
      try {
        const response = await fetch("/api/backend/ingest/url", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: importUrl.trim(),
            title: urlTitle.trim() || undefined,
            category,
          }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(formatDetail(data.detail, "Could not import this URL."));
        setResult(data as UploadResult);
        setImportUrl("");
        setUrlTitle("");
        await fetchDocuments(false);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not import this URL.");
      } finally {
        setBusy(false);
      }
    }
  }

  function triggerReupload(docId: string) {
    reuploadTargetIdRef.current = docId;
    reuploadInputRef.current?.click();
  }

  async function handleReuploadFile(selectedFile: File | null) {
    const targetId = reuploadTargetIdRef.current;
    reuploadTargetIdRef.current = null;
    if (reuploadInputRef.current) reuploadInputRef.current.value = "";
    if (!targetId || !selectedFile) return;

    setReuploadingId(targetId);
    setError("");
    setResult(null);
    const body = new FormData();
    body.append("file", selectedFile);
    try {
      const response = await fetch(`/api/backend/documents/${encodeURIComponent(targetId)}/reupload`, {
        method: "POST",
        body,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(formatDetail(data.detail, "Could not upload new version."));
      setResult(data as UploadResult);
      await fetchDocuments(false);
      if (viewingDoc?.id === targetId) {
        void loadPassages(viewingDoc, 0, chunkSearch);
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not upload new version.");
    } finally {
      setReuploadingId(null);
    }
  }

  async function updateCategory(doc: KnowledgeDocument, nextCategory: string) {
    if (doc.id === "legacy") return;
    try {
      const response = await fetch(`/api/backend/documents/${encodeURIComponent(doc.id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ category: nextCategory }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(formatDetail(data.detail, "Could not update category."));
      setDocuments((prev) => prev.map((item) => (item.id === doc.id ? { ...item, category: data.category } : item)));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update category.");
    }
  }

  async function removeDocument(document: KnowledgeDocument) {
    if (!window.confirm(`Remove “${document.filename}” and its indexed content?`)) return;
    setRemovingId(document.id);
    setError("");
    try {
      const response = await fetch(`/api/backend/documents/${encodeURIComponent(document.id)}`, { method: "DELETE" });
      const data = await response.json();
      if (!response.ok) throw new Error(formatDetail(data.detail, "The document could not be removed."));
      if (viewingDoc?.id === document.id) setViewingDoc(null);
      await fetchDocuments(false);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The document could not be removed.");
    } finally {
      setRemovingId(null);
    }
  }

  const loadPassages = useCallback(async (doc: KnowledgeDocument, offset = 0, q = "") => {
    setViewingDoc(doc);
    setLoadingChunks(true);
    setChunkOffset(offset);
    try {
      const params = new URLSearchParams({
        limit: String(CHUNK_PAGE_SIZE),
        offset: String(offset),
      });
      if (q.trim()) params.set("q", q.trim());
      const response = await fetch(`/api/backend/documents/${encodeURIComponent(doc.id)}/chunks?${params.toString()}`, { cache: "no-store" });
      const data = await response.json();
      if (!response.ok) throw new Error(formatDetail(data.detail, "Could not fetch document passages."));
      setDocChunks(data.chunks || []);
      setTotalChunksCount(typeof data.total_chunks === "number" ? data.total_chunks : (data.chunks || []).length);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not fetch passages.");
    } finally {
      setLoadingChunks(false);
    }
  }, []);

  return (
    <DashboardLayout
      active="documents"
      title="Knowledge Base & Documents"
      subtitle="Upload policies, paste playbooks, or import help-center URLs into PostgreSQL pgvector (768-dim)."
    >
      <input
        ref={reuploadInputRef}
        type="file"
        accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.log"
        style={{ display: "none" }}
        onChange={(e) => void handleReuploadFile(e.target.files?.[0] || null)}
      />

      {/* ── Knowledge Base Telemetry Metrics ── */}
      <section className="queue-stats-grid" style={{ marginBottom: "24px" }} aria-label="Knowledge Base statistics">
        <div className="queue-stat-card">
          <span className="queue-stat-label">Indexed Documents</span>
          <span className="queue-stat-value">
            {nonLegacyDocs.length} <small style={{ fontSize: "14px", color: "var(--text-muted)" }}>/ {maxDocuments}</small>
          </span>
          <span className="queue-stat-sub">
            {isLimitReached ? "Workspace capacity reached" : `${maxDocuments - nonLegacyDocs.length} upload slots remaining`}
          </span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Vector Passages</span>
          <span className="queue-stat-value" style={{ color: "#38bdf8" }}>{totalChunks}</span>
          <span className="queue-stat-badge cyan">Hybrid Vector + FTS</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Indexed Storage</span>
          <span className="queue-stat-value" style={{ color: "#34d399" }}>{(totalBytes / 1024).toFixed(1)} KB</span>
          <span className="queue-stat-badge emerald">Parsed & Sanitized</span>
        </div>
        <div className="queue-stat-card">
          <span className="queue-stat-label">Vector Dimensions</span>
          <span className="queue-stat-value" style={{ fontSize: "18px", color: "#a5b4fc", fontFamily: "var(--font-mono)" }}>768-dim</span>
          <span className="queue-stat-sub">pgvector HNSW cosine index</span>
        </div>
      </section>

      {/* ── Multi-Source Ingestion Card ── */}
      <section className="card document-upload-card" style={{ padding: "28px", marginBottom: "28px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: "12px", flexWrap: "wrap", marginBottom: "18px" }}>
          <div className="tab-nav" style={{ marginBottom: 0 }}>
            <button
              type="button"
              className={`tab-nav-btn ${ingestMode === "file" ? "active" : ""}`}
              onClick={() => { setIngestMode("file"); setError(""); setResult(null); }}
            >
              Upload File
            </button>
            <button
              type="button"
              className={`tab-nav-btn ${ingestMode === "text" ? "active" : ""}`}
              onClick={() => { setIngestMode("text"); setError(""); setResult(null); }}
            >
              Paste Text
            </button>
            <button
              type="button"
              className={`tab-nav-btn ${ingestMode === "url" ? "active" : ""}`}
              onClick={() => { setIngestMode("url"); setError(""); setResult(null); }}
            >
              Import URL
            </button>
          </div>

          <label style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "12.5px", color: "var(--text-secondary)" }}>
            <span>Category:</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              style={{ padding: "6px 10px", fontSize: "12.5px", borderRadius: "8px" }}
            >
              {DEFAULT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </label>
        </div>

        {ingestMode === "file" && (
          <label className="document-dropzone" style={{ opacity: isLimitReached ? 0.7 : 1 }}>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,.txt,.md,.csv,.json,.html,.htm,.xml,.log"
              disabled={isLimitReached}
              onChange={(event) => { setFile(event.target.files?.[0] || null); setError(""); setResult(null); }}
            />
            <span className="document-upload-icon" aria-hidden="true">↑</span>
            <strong>{isLimitReached ? `Upload limit reached (${maxDocuments} files)` : file ? file.name : "Choose a document to upload"}</strong>
            <span>
              {isLimitReached
                ? "Remove an existing document below to upload a new one"
                : file
                  ? `${(file.size / 1024).toFixed(1)} KB · Choose another file`
                  : "PDF, TXT, Markdown, CSV, JSON, HTML, XML, or LOG (max 15 MB)"}
            </span>
          </label>
        )}

        {ingestMode === "text" && (
          <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            <input
              type="text"
              placeholder="Document title (e.g. Refund Policy 2026)"
              value={textTitle}
              onChange={(e) => setTextTitle(e.target.value)}
              maxLength={150}
              disabled={isLimitReached}
            />
            <textarea
              rows={6}
              placeholder="Paste your company policy, SOP, or FAQ text here..."
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              disabled={isLimitReached}
            />
          </div>
        )}

        {ingestMode === "url" && (
          <div className="workflow-form-row">
            <input
              type="url"
              placeholder="https://docs.yourcompany.com/returns-policy"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              disabled={isLimitReached}
            />
            <input
              type="text"
              placeholder="Optional title (auto-detected if blank)"
              value={urlTitle}
              onChange={(e) => setUrlTitle(e.target.value)}
              maxLength={150}
              disabled={isLimitReached}
            />
          </div>
        )}

        <div className="document-upload-actions">
          <p>
            {isLimitReached
              ? `You have reached the ${maxDocuments}-document workspace limit. Delete an unused file to add another.`
              : "Content is extracted, chunked, and indexed with background processing for large files."}
          </p>
          <button
            className="button-primary"
            disabled={
              busy ||
              isLimitReached ||
              (ingestMode === "file" && !file) ||
              (ingestMode === "text" && (!textTitle.trim() || textContent.trim().length < 10)) ||
              (ingestMode === "url" && !importUrl.trim())
            }
            onClick={() => void submitIngest()}
          >
            {busy
              ? "Indexing…"
              : isLimitReached
                ? `Limit reached (${maxDocuments}/${maxDocuments})`
                : ingestMode === "file"
                  ? "Upload document"
                  : ingestMode === "text"
                    ? "Save & Index Text"
                    : "Fetch & Index URL"}
          </button>
        </div>
        {error && <p className="inline-error" role="alert">{error}</p>}
        {result && <p className="upload-success" role="status">✓ {result.message}</p>}
      </section>

      {/* ── Knowledge Library ── */}
      <section className="document-library" aria-labelledby="document-library-heading">
        <div className="document-library-heading">
          <div>
            <p className="eyebrow">KNOWLEDGE LIBRARY</p>
            <h2 id="document-library-heading">Uploaded documents</h2>
            <p>Documents are isolated to your workspace, versioned, and categorized for Policy Copilot and workflows.</p>
          </div>
          <div style={{ display: "flex", gap: "10px", alignItems: "center", flexWrap: "wrap" }}>
            {availableCategories.length > 1 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                aria-label="Filter by category"
                style={{ padding: "7px 12px", fontSize: "12.5px", borderRadius: "8px" }}
              >
                {availableCategories.map((cat) => (
                  <option key={cat} value={cat}>{cat === "All" ? "All categories" : cat}</option>
                ))}
              </select>
            )}
            {documents.length > 0 && (
              <input
                type="search"
                placeholder="Filter documents…"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                style={{
                  padding: "7px 14px",
                  borderRadius: "8px",
                  background: "var(--bg-input)",
                  border: "1px solid var(--border-card)",
                  color: "var(--text-primary)",
                  fontSize: "12.5px",
                  width: "200px",
                }}
              />
            )}
            <span style={{ fontSize: "12px", color: "var(--text-muted)", fontWeight: 500 }}>
              {nonLegacyDocs.length} / {maxDocuments} files {isLimitReached && <span style={{ color: "var(--accent-rose)", marginLeft: "4px" }}>(Cap reached)</span>}
            </span>
          </div>
        </div>

        {loadingDocuments ? (
          <div className="document-library-empty"><span className="spinner" /> Loading your documents…</div>
        ) : documents.length === 0 ? (
          <div className="document-library-empty"><span>▤</span><strong>No documents yet</strong><small>Upload your first policy or playbook to give the assistant trusted context.</small></div>
        ) : filteredDocuments.length === 0 ? (
          <div className="document-library-empty"><span>⌕</span><strong>No matching documents</strong><small>No files match your filter. Clear filters to see all files.</small></div>
        ) : (
          <div className="document-library-list">
            {filteredDocuments.map((doc) => {
              const docStatus = doc.status || "ready";
              const isProcessing = docStatus === "processing";
              const isFailed = docStatus === "failed";
              return (
                <article className="document-library-row" key={doc.id}>
                  <span className="document-library-icon">▤</span>
                  <div className="document-library-info">
                    <div style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}>
                      <strong>{doc.filename}</strong>
                      <span style={{ fontSize: "10.5px", padding: "1px 7px", borderRadius: "99px", background: "rgba(99,102,241,0.14)", border: "1px solid rgba(99,102,241,0.3)", color: "#a5b4fc", fontFamily: "var(--font-mono)" }}>
                        v{doc.version || 1}
                      </span>
                      {isProcessing && (
                        <span className="metric-badge amber">⏳ Indexing…</span>
                      )}
                      {isFailed && (
                        <span className="metric-badge" style={{ background: "var(--accent-rose-dim)", border: "1px solid rgba(244,63,94,0.3)", color: "#fb7185" }} title={doc.error_message || "Indexing failed"}>
                          ✕ Failed
                        </span>
                      )}
                    </div>
                    <small>
                      {doc.chunk_count} searchable sections
                      {doc.size_bytes ? ` · ${(doc.size_bytes / 1024).toFixed(0)} KB` : ""}
                      {doc.created_at ? ` · Updated ${new Date(doc.updated_at || doc.created_at).toLocaleDateString()}` : ""}
                      {isFailed && doc.error_message ? ` · ${doc.error_message}` : ""}
                    </small>
                  </div>
                  <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
                    {doc.id !== "legacy" && (
                      <select
                        value={doc.category || "General"}
                        onChange={(e) => void updateCategory(doc, e.target.value)}
                        aria-label={`Category for ${doc.filename}`}
                        style={{ padding: "5px 9px", fontSize: "11.5px", borderRadius: "7px", background: "rgba(255,255,255,0.03)" }}
                      >
                        {DEFAULT_CATEGORIES.map((cat) => (
                          <option key={cat} value={cat}>{cat}</option>
                        ))}
                      </select>
                    )}
                    {doc.id !== "legacy" && (
                      <button
                        type="button"
                        className="button-secondary"
                        style={{ padding: "6px 11px", fontSize: "12px", borderRadius: "8px" }}
                        disabled={reuploadingId === doc.id || isProcessing}
                        onClick={() => triggerReupload(doc.id)}
                        title="Upload a new version of this document"
                      >
                        {reuploadingId === doc.id ? "Updating…" : "New Version"}
                      </button>
                    )}
                    <button
                      type="button"
                      className="button-secondary"
                      style={{ padding: "6px 12px", fontSize: "12px", borderRadius: "8px" }}
                      disabled={isProcessing}
                      onClick={() => {
                        setChunkSearch("");
                        void loadPassages(doc, 0, "");
                      }}
                    >
                      View Passages
                    </button>
                    <button
                      className="document-remove"
                      disabled={removingId === doc.id}
                      onClick={() => void removeDocument(doc)}
                      aria-label={`Remove ${doc.filename}`}
                    >
                      {removingId === doc.id ? "Removing…" : "Remove"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* ── Slide-over Passages Drawer ── */}
      {viewingDoc && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.65)",
            backdropFilter: "blur(4px)",
            zIndex: 999,
            display: "flex",
            justifyContent: "flex-end",
          }}
          onClick={() => setViewingDoc(null)}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "600px",
              height: "100%",
              background: "var(--bg-card)",
              borderLeft: "1px solid var(--border-card)",
              display: "flex",
              flexDirection: "column",
              boxShadow: "-8px 0 32px rgba(0, 0, 0, 0.4)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: "20px 24px", borderBottom: "1px solid var(--border-card)", display: "flex", flexDirection: "column", gap: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <p className="eyebrow" style={{ marginBottom: "4px" }}>INDEXED VECTOR CHUNKS · v{viewingDoc.version || 1}</p>
                  <h3 style={{ margin: 0, fontSize: "16px", color: "var(--text-primary)" }}>{viewingDoc.filename}</h3>
                  <p style={{ margin: "4px 0 0", fontSize: "12px", color: "var(--text-muted)" }}>
                    {totalChunksCount} matching passages stored in PostgreSQL pgvector (768-dim)
                  </p>
                </div>
                <button
                  type="button"
                  className="button-secondary"
                  style={{ padding: "4px 10px", fontSize: "12px" }}
                  onClick={() => setViewingDoc(null)}
                >
                  ✕ Close
                </button>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadPassages(viewingDoc, 0, chunkSearch);
                }}
                style={{ display: "flex", gap: "8px" }}
              >
                <input
                  type="search"
                  placeholder="Search inside passages…"
                  value={chunkSearch}
                  onChange={(e) => setChunkSearch(e.target.value)}
                  style={{ flex: 1, padding: "7px 12px", fontSize: "12.5px" }}
                />
                <button type="submit" className="button-secondary" style={{ padding: "7px 14px", fontSize: "12px" }}>
                  Search
                </button>
              </form>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px", display: "flex", flexDirection: "column", gap: "16px" }}>
              {loadingChunks ? (
                <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)", fontSize: "13px" }}>
                  <span className="spinner" style={{ marginRight: "8px" }} /> Loading vector passages…
                </div>
              ) : docChunks.length === 0 ? (
                <div style={{ textAlign: "center", padding: "40px 0", color: "var(--text-muted)", fontSize: "13px" }}>
                  No passages found{chunkSearch ? ` matching “${chunkSearch}”` : ""}.
                </div>
              ) : (
                docChunks.map((chunk, idx) => (
                  <div
                    key={chunk.id}
                    style={{
                      background: "rgba(255, 255, 255, 0.02)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "10px",
                      padding: "16px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "8px" }}>
                      <span style={{ fontSize: "11px", fontWeight: 600, color: "var(--accent-cyan)", fontFamily: "var(--font-mono)" }}>
                        PASSAGE #{chunkOffset + idx + 1} · ID {chunk.id}
                      </span>
                      <span style={{ fontSize: "11px", color: "var(--text-muted)" }}>
                        {chunk.content.length} chars
                      </span>
                    </div>
                    <pre
                      style={{
                        whiteSpace: "pre-wrap",
                        wordBreak: "break-word",
                        fontSize: "12.5px",
                        color: "var(--text-secondary)",
                        margin: 0,
                        lineHeight: "1.6",
                        fontFamily: "inherit",
                      }}
                    >
                      {chunk.content}
                    </pre>
                  </div>
                ))
              )}
            </div>

            {totalChunksCount > CHUNK_PAGE_SIZE && (
              <div style={{ padding: "14px 24px", borderTop: "1px solid var(--border-card)", display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: "12px", color: "var(--text-secondary)" }}>
                <span>
                  Showing {chunkOffset + 1}–{Math.min(chunkOffset + CHUNK_PAGE_SIZE, totalChunksCount)} of {totalChunksCount}
                </span>
                <div style={{ display: "flex", gap: "8px" }}>
                  <button
                    type="button"
                    className="button-secondary"
                    style={{ padding: "5px 12px", fontSize: "12px" }}
                    disabled={chunkOffset === 0 || loadingChunks}
                    onClick={() => void loadPassages(viewingDoc, Math.max(0, chunkOffset - CHUNK_PAGE_SIZE), chunkSearch)}
                  >
                    ← Prev
                  </button>
                  <button
                    type="button"
                    className="button-secondary"
                    style={{ padding: "5px 12px", fontSize: "12px" }}
                    disabled={chunkOffset + CHUNK_PAGE_SIZE >= totalChunksCount || loadingChunks}
                    onClick={() => void loadPassages(viewingDoc, chunkOffset + CHUNK_PAGE_SIZE, chunkSearch)}
                  >
                    Next →
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </DashboardLayout>
  );
}
