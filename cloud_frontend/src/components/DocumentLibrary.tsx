"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { MotionSelect } from "@/components/MotionSelect";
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
  const [selected, setSelected] = useState<string | null>(null);
  const [chosenIds, setChosenIds] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [uploadNotice, setUploadNotice] = useState("");
  const [pendingDelete, setPendingDelete] = useState<Document | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const [nextDocs, nextMe] = await Promise.all([client.listDocuments(), client.me()]);
    setDocs(nextDocs);
    setMe(nextMe);
    setSelected((current) => nextDocs.some((doc) => doc.id === current) ? current : nextDocs[0]?.id || null);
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

  const selectedDoc = docs.find((doc) => doc.id === selected) || null;
  const selectedDocumentId = selectedDoc?.id;
  const readyDocs = docs.filter((doc) => doc.status === "ready");
  const askSelectedHref = chosenIds.length
    ? `/chat/${chosenIds[0]}?pdfs=${encodeURIComponent(chosenIds.join(","))}`
    : null;

  useEffect(() => {
    setChosenIds(selectedDoc?.status === "ready" ? [selectedDoc.id] : []);
  }, [selectedDocumentId, selectedDoc?.status]);

  useEffect(() => {
    setChosenIds((current) => current.filter((id) => readyDocs.some((doc) => doc.id === id)));
  }, [docs]);

  useEffect(() => {
    if (!selectedDocumentId || !session?.user.id) return;
    window.dispatchEvent(new CustomEvent("bookrag-selected-document", {
      detail: { userId: session.user.id, documentId: selectedDocumentId },
    }));
  }, [selectedDocumentId, session?.user.id]);

  async function onUpload(file: File) {
    setError("");
    setUploadNotice("");
    try {
      const created = await client.uploadDocument(file);
      await refresh();
      setSelected(created.id);
      setUploadNotice(created.already_exists
        ? "This PDF is already in your library. We opened the existing book; no upload slot was used."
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

      {docs.length > 0 ? <div className="library-book-toolbar">
        <div className="library-book-picker">
          <label htmlFor="library-book-select">Select a book <span>({docs.length})</span></label>
          <MotionSelect id="library-book-select" label="Select a book" value={selectedDoc?.id || ""} onChange={(id) => { setSelected(id); setUploadNotice(""); }}
            options={docs.map((doc) => ({ value: doc.id, label: `${doc.title}${doc.is_sample ? " · Demo PDF" : ""} — ${doc.status}` }))} />
        </div>
        <UploadDropzone onFile={onUpload} compact />
      </div> : null}

      {uploadNotice ? <p className="library-upload-notice" role="status">{uploadNotice}</p> : null}

      {readyDocs.length > 1 ? <section className="library-multi-select" aria-label="Choose PDFs for a question">
        <div className="library-multi-heading">
          <div><p className="eyebrow">ASK ACROSS YOUR LIBRARY</p><h2>Choose PDFs for a question</h2>
            <p>Select up to five ready PDFs. PagesQ will answer from the ones you choose.</p></div>
          {askSelectedHref ? <Link className="primary" href={askSelectedHref}>Ask {chosenIds.length === 1 ? "this PDF" : `${chosenIds.length} PDFs`} <span aria-hidden="true">→</span></Link> : null}
        </div>
        <div className="library-multi-list">{readyDocs.map((item) => (
          <label key={item.id}><input type="checkbox" checked={chosenIds.includes(item.id)}
            disabled={!chosenIds.includes(item.id) && chosenIds.length >= 5}
            onChange={(event) => setChosenIds((ids) => event.target.checked
              ? [...ids, item.id] : ids.filter((id) => id !== item.id))} />
            <span>{item.title}{item.is_sample ? " · Demo PDF" : ""}</span></label>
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

      {selectedDoc ? (
        <section className="document-detail" aria-label="Selected PDF details" id="books" key={selectedDoc.id}>
          <div>
            <p className="eyebrow">SELECTED PDF</p>
            <h2>{selectedDoc.title}{selectedDoc.is_sample ? " · Demo PDF" : ""}</h2>
            <p className="document-detail-meta">{selectedDoc.filename}{selectedDoc.page_count > 0 ? ` · ${selectedDoc.page_count} PDF pages` : ""}{selectedDoc.passage_count > 0 ? ` · ${selectedDoc.passage_count} passages` : ""}</p>
            {selectedDoc.error ? <p className="error-card">{selectedDoc.error}</p> : null}
            {selectedDoc.status === "ready" ? <p className="document-detail-description">{selectedDoc.is_sample
              ? "This demo PDF is ready to try. You can open cited pages and add or remove your own PDFs. The shared demo book cannot be removed."
              : "Your PDF is ready. Open it to ask a question and check the cited page."}</p> : null}
            {selectedDoc.status === "queued" || selectedDoc.status === "processing" ? (
              <div className="processing-summary" aria-label="PDF processing progress" role="status">
                <p>We are preparing this PDF. You can leave this page and return later; the status updates automatically.</p>
                <ol>
                  <li className={selectedDoc.status === "queued" ? "current" : "done"}><span aria-hidden="true" /> PDF received</li>
                  <li className={selectedDoc.status === "processing" ? "current" : "upcoming"}><span aria-hidden="true" /> Preparing the book for questions</li>
                  <li className="upcoming"><span aria-hidden="true" /> Ready to ask</li>
                </ol>
                <div className="processing-progress" aria-hidden="true"><span /></div>
              </div>
            ) : null}
            {selectedDoc.status === "failed" ? <p>We could not prepare this PDF. Remove it and try a digital-text PDF.</p> : null}
          </div>
          <div className="document-detail-action">
            <StatusBadge status={selectedDoc.status} />
            {selectedDoc.status === "ready" ? <Link className="primary" href={`/chat/${selectedDoc.id}`}>Ask this PDF <span aria-hidden="true">→</span></Link> : null}
            {!selectedDoc.is_sample ? <button type="button" className="book-delete" aria-label={`Remove ${selectedDoc.title}`} onClick={() => setPendingDelete(selectedDoc)}>Remove PDF</button> : null}
          </div>
        </section>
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
