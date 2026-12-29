"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadDropzone } from "@/components/UploadDropzone";
import { getClient } from "@/lib/api";
import type { Document, MeResponse } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useApiGuard } from "@/lib/auth/useApiGuard";
import { DAILY_QUESTION_LIMIT, DAILY_UPLOAD_LIMIT, DOCUMENT_POLL_MS } from "@/lib/config";

export function DocumentLibrary() {
  const { getAccessToken, session } = useAuth();
  const client = useMemo(() => getClient(getAccessToken), [getAccessToken]);
  const guard = useApiGuard();
  const [docs, setDocs] = useState<Document[]>([]);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const selectionTouched = useRef(false);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [nextDocs, nextMe] = await Promise.all([client.listDocuments(), client.me()]);
    setDocs(nextDocs);
    setMe(nextMe);
    setChosenIds((current) => {
      const ready = nextDocs.filter((doc) => doc.status === "ready");
      const valid = current.filter((id) => ready.some((doc) => doc.id === id));
      return valid.length || selectionTouched.current ? valid : ready[0] ? [ready[0].id] : [];
    });
    window.dispatchEvent(new CustomEvent("bookrag-documents-loaded", {
      detail: { userId: session?.user.id, documentIds: nextDocs.map((doc) => doc.id) },
    }));
  }, [client, session?.user.id]);

  useEffect(() => {
    let cancelled = false;
    void refresh()
      .catch(async (err) => {
        if (!cancelled) setError(await guard(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [guard, refresh]);

  useEffect(() => {
    const busy = docs.some((d) => d.status === "queued" || d.status === "processing");
    if (!busy) return;
    const timer = window.setInterval(() => {
      void refresh().catch(() => undefined);
    }, DOCUMENT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [docs, refresh]);

  const askSelectedHref = chosenIds.length
    ? `/chat/${chosenIds[0]}?pdfs=${encodeURIComponent(chosenIds.join(","))}`
    : null;

  useEffect(() => {
    if (!chosenIds[0] || !session?.user.id) return;
    window.dispatchEvent(new CustomEvent("bookrag-selected-document", {
      detail: { userId: session.user.id, documentId: chosenIds[0] },
    }));
  }, [chosenIds, session?.user.id]);

  async function onUpload(file: File) {
    setError("");
    setUploadNotice("");
    try {
      const created = await client.uploadDocument(file);
      await refresh();
      if (created.status === "ready") {
        selectionTouched.current = true;
        setChosenIds([created.id]);
      }
      setUploadNotice(created.already_exists
        ? "This PDF is already in your library. It is selected for questions; no upload slot was used."
        : `Added ${created.filename}. PagesQ is preparing it for questions.`);
    } catch (err) {
      throw new Error(await guard(err));
    }
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await client.deleteDocument(pendingDelete.id);
      setPendingDelete(null);
      await refresh();
    } catch (err) {
      setError(await guard(err));
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="page library-page">
      <div className="page-heading">
        <div>
          <p className="eyebrow">YOUR PRIVATE COLLECTION</p>
          <h1>Personal Library</h1>
          <p>Upload PDFs, then ask questions using one book or a selection from your library.</p>
        </div>
        <div className="usage" aria-label="Daily usage">
          <span>Uploads {me?.daily_uploads_used ?? "—"}/{DAILY_UPLOAD_LIMIT}</span>
          <span>Questions {me?.daily_questions_used ?? "—"}/{DAILY_QUESTION_LIMIT}</span>
          {client.mode === "mock" ? <span>Mock preview</span> : null}
        </div>
      </div>

      {error ? <p className="error-card" role="alert">{error}</p> : null}

      {uploadNotice ? <p className="library-upload-notice" role="status">{uploadNotice}</p> : null}

      {docs.length > 0 ? <section className="library-multi-select" aria-label="Choose PDFs for a question" id="books">
        <div className="library-multi-heading">
          <div><p className="eyebrow">ASK ACROSS YOUR LIBRARY</p><h2>Choose PDFs for a question</h2>
            <p>Select up to five ready PDFs. PagesQ will answer from the ones you choose.</p></div>
          <div className="library-multi-actions">
            <UploadDropzone onFile={onUpload} compact />
            {askSelectedHref ? <Link className="primary" href={askSelectedHref}>Ask {chosenIds.length} {chosenIds.length === 1 ? "PDF" : "PDFs"} <span aria-hidden="true">→</span></Link> : null}
          </div>
        </div>
        <div className="library-document-list">{docs.map((item) => (
          <div className="library-document-row" key={item.id}>
            <div className="library-document-main">
              <label><input type="checkbox" checked={chosenIds.includes(item.id)}
                disabled={item.status !== "ready" || (!chosenIds.includes(item.id) && chosenIds.length >= 5)}
                onChange={(event) => {
                  selectionTouched.current = true;
                  setChosenIds((ids) => event.target.checked
                    ? [...ids, item.id] : ids.filter((id) => id !== item.id));
                }} />
                <span>{item.title}{item.is_sample ? " · Demo PDF" : ""}</span></label>
              <p>{item.filename}{item.page_count > 0 ? ` · ${item.page_count} PDF pages` : ""}{item.passage_count > 0 ? ` · ${item.passage_count} passages` : ""}</p>
              {item.error ? <p className="error-card">{item.error}</p> : null}
              {item.status === "queued" || item.status === "processing" ? <div className="processing-summary" role="status">
                <p>Preparing this PDF. It will become selectable when ready.</p>
                <div className="processing-progress" aria-hidden="true"><span /></div>
              </div> : null}
            </div>
            <div className="library-document-actions">
              <StatusBadge status={item.status} />
              {!item.is_sample ? <button type="button" className="book-delete" aria-label={`Remove ${item.title}`} onClick={() => setPendingDelete(item)}>Remove PDF</button> : null}
            </div>
          </div>
        ))}</div>
        {!chosenIds.length ? <p className="library-multi-hint">Select at least one PDF to ask a question.</p> : null}
      </section> : null}

      {loading ? <p className="status pulse">Loading documents…</p> : null}
      {!loading && docs.length === 0 ? (
        <div className="library-welcome" id="books">
          <div>
            <p className="eyebrow">START HERE</p>
            <h2>Your library starts with a PDF</h2>
            <p>Upload a digital-text PDF. PagesQ will prepare it for search, then you can ask questions and check answers against the original pages.</p>
          </div>
          <div className="welcome-upload"><UploadDropzone onFile={onUpload} /></div>
        </div>
      ) : null}

      {pendingDelete ? (
        <ConfirmDialog
          title="Remove this PDF?"
          body={`Delete ${pendingDelete.filename} from your private library. This cannot be undone in the UI.`}
          confirmLabel="Delete"
          busy={deleting}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => void confirmDelete()}
        />
      ) : null}
    </div>
  );
}
