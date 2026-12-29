"use client";

import { useState } from "react";
import type { Answer, Citation } from "@/lib/api/types";
import { EvidenceBadge } from "@/components/StatusBadge";
type FullText = { text: string; source: "passage" | "page" };

function Passage({ citation, preview, onExpand }: { citation: Citation; preview: string; onExpand?: (citation: Citation) => Promise<FullText> }) {
  const [full, setFull] = useState<FullText | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  if (preview.trim() === citation.excerpt.trim() && !citation.excerpt.endsWith("…")) return null;
  async function expand() {
    setLoading(true);
    setError(false);
    try {
      setFull(onExpand ? await onExpand(citation) : { text: citation.excerpt, source: "passage" });
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }
  return <div className="full-passage">
    {!full ? <button type="button" onClick={() => void expand()} disabled={loading}>{loading ? "Opening full passage…" : "Show full passage"}</button> : <>
      {full.source === "page" ? <strong>Full PDF page text</strong> : null}
      <p>{full.text}</p>
    </>}
    {error ? <p role="alert">Could not load the full passage. Please try again.</p> : null}
  </div>;
}

export function CitationPanel({
  answer,
  filename,
  filenames,
  sampleMode = false,
  selected,
  onSelect,
  onExpand,
}: {
  answer: Answer | null;
  question: string;
  filename: string;
  filenames?: Record<string, string>;
  sampleMode?: boolean;
  selected: Citation | null;
  onSelect: (citation: Citation) => void;
  onExpand?: (citation: Citation) => Promise<FullText>;
}) {
  if (!answer) {
    return (
      <div className="empty">
        Cited PDF filename, page number, and supporting excerpt will appear here after you ask.
      </div>
    );
  }
  if (answer.evidence_status === "unverified" || !answer.enough_evidence || answer.citations.length === 0) {
    return (
      <div>
        <EvidenceBadge enough={false} status={answer.evidence_status} />
        <p className="empty">
          No cited passage was returned. A related page is not treated as proof of a document-wide
          absence.
        </p>
      </div>
    );
  }
  return (
    <div className="cite-list">
      {answer.citations.map((citation, index) => {
        const active = selected?.passage_id === citation.passage_id;
        const words = citation.excerpt.trim().split(/\s+/);
        const preview = sampleMode || words.length <= 24 ? citation.excerpt : words.slice(0, 24).join(" ") + "…";
        return (
          <article key={citation.passage_id} className={`cite-card ${active ? "active" : ""}`}>
            {sampleMode ? <div className="cite-select">
              <span className="cite-heading"><strong>{citation.document_id ? (filenames?.[citation.document_id] || "Loading source PDF…") : filename} · p. {citation.pdf_page}</strong><span>{index + 1}/{answer.citations.length}</span></span>
              <EvidenceBadge enough={answer.enough_evidence} status={answer.evidence_status} />
              {preview ? <span className="excerpt">{preview}</span> : null}
            </div> : <button type="button" className="cite-select" aria-pressed={active} onClick={() => onSelect(citation)}>
              <span className="cite-heading"><strong>{citation.document_id ? (filenames?.[citation.document_id] || "Loading source PDF…") : filename} · p. {citation.pdf_page}</strong><span>{index + 1}/{answer.citations.length}</span></span>
              <EvidenceBadge enough={answer.enough_evidence} status={answer.evidence_status} />
              {preview ? <span className="excerpt">{preview}</span> : <span className="excerpt-note">No reliable short excerpt found. Open the full passage to check this citation.</span>}
            </button>}
            {!sampleMode ? <Passage citation={citation} preview={preview} onExpand={onExpand} /> : null}
          </article>
        );
      })}
    </div>
  );
}
