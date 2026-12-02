"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { CitationPanel } from "@/components/CitationPanel";
import { PdfViewer } from "@/components/PdfViewer";
import { getClient } from "@/lib/api";
import { isWithheldAnswer, type Citation, type Document } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useApiGuard } from "@/lib/auth/useApiGuard";
import { loadHistory, type ChatTurn } from "@/lib/chat/history";
import { displayAnswerText } from "@/lib/chat/display";

export function AnswerEvidence({ documentId, turnId }: { documentId: string; turnId: string }) {
  const { getAccessToken, session } = useAuth();
  const client = useMemo(() => getClient(getAccessToken), [getAccessToken]);
  const guard = useApiGuard();
  const [doc, setDoc] = useState<Document | null>(null);
  const [turn, setTurn] = useState<ChatTurn | null>(null);
  const [selected, setSelected] = useState<Citation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const pdfColumnRef = useRef<HTMLDivElement>(null);

  function showCitation(citation: Citation) {
    setSelected(citation);
    if (window.matchMedia("(max-width: 1050px)").matches) {
      requestAnimationFrame(() => pdfColumnRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  useEffect(() => {
    if (!session) return;
    const found = loadHistory(session.user.id, documentId).find((item) => item.id === turnId) ?? null;
    setTurn(found);
    setSelected(found?.answer?.citations[0] ?? null);
    setLoaded(true);
    if (!found?.answer?.citations.length) return;
    let current = true;
    void Promise.all(found.answer.citations.map(async (citation) => {
      try { return await client.getPassage(documentId, citation.passage_id); }
      catch { return citation; }
    })).then((citations) => {
      if (!current) return;
      setTurn({ ...found, answer: { ...found.answer!, citations } });
      setSelected(citations[0] ?? null);
    });
    return () => { current = false; };
  }, [client, documentId, session, turnId]);

  useEffect(() => {
    void client.getDocument(documentId).then(setDoc).catch(async (err) => setError(await guard(err)));
  }, [client, documentId, guard]);

  const back = `/chat/${documentId}`;
  return <div className="page evidence-page">
    <div className="chat-heading">
      <div>
        <p className="eyebrow"><Link href={back}>Back to questions</Link> <span aria-hidden="true">›</span> Evidence</p>
        <h1>Evidence and PDF</h1>
        <p>Check the passages and original page for this answer.</p>
      </div>
      <Link className="ghost" href={back}>Back to questions</Link>
    </div>
    {error ? <p className="error-card" role="alert">{error}</p> : null}
    {!loaded ? <p className="status">Loading evidence…</p> : !turn?.answer ? <div className="empty">This answer is not available in this browser. <Link href={back}>Return to the questions</Link>.</div> : <>
      <section className="evidence-answer-summary" aria-label="Selected answer">
        <p className="eyebrow">QUESTION</p>
        <h2>{turn.question}</h2>
        <p>{isWithheldAnswer(turn.answer) ? "The model claimed support without a valid citation, so this answer is withheld." : displayAnswerText(turn.answer.answer)}</p>
      </section>
      <div className="evidence-workspace">
        <section className="evidence-citations" aria-label="Cited passages">
          <div className="section-heading"><h2>Cited passages</h2><span>{turn.answer.citations.length} from {doc?.title || "this PDF"}</span></div>
          <CitationPanel answer={turn.answer} question={turn.question} filename={doc?.filename || "document.pdf"} selected={selected} onSelect={showCitation} />
        </section>
        <div className="evidence-pdf-column" ref={pdfColumnRef}>
          {selected ? <div className="pdf-panel"><PdfViewer documentId={documentId} filename={doc?.filename || "document.pdf"} page={selected.pdf_page} client={client} large /></div> : <p className="empty">This answer has no cited PDF page to display.</p>}
        </div>
      </div>
    </>}
  </div>;
}
