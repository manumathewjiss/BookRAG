"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { CitationPanel } from "@/components/CitationPanel";
import { AnswerContent } from "@/components/AnswerContent";
import { MotionSelect } from "@/components/MotionSelect";
import { PdfViewer } from "@/components/PdfViewer";
import { getClient } from "@/lib/api";
import { isWithheldAnswer, type Citation, type Document } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useApiGuard } from "@/lib/auth/useApiGuard";
import { loadHistory, type ChatTurn } from "@/lib/chat/history";

export function AnswerEvidence({ documentId, turnId }: { documentId: string; turnId: string }) {
  const router = useRouter();
  const { getAccessToken, session } = useAuth();
  const client = useMemo(() => getClient(getAccessToken), [getAccessToken]);
  const guard = useApiGuard();
  const [doc, setDoc] = useState<Document | null>(null);
  const [sourceDocs, setSourceDocs] = useState<Record<string, Document>>({});
  const [turn, setTurn] = useState<ChatTurn | null>(null);
  const [answeredTurns, setAnsweredTurns] = useState<ChatTurn[]>([]);
  const [selected, setSelected] = useState<Citation | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const pdfColumnRef = useRef<HTMLDivElement>(null);
  const pdfForTextRef = useRef<Map<string, Promise<import("pdfjs-dist").PDFDocumentProxy>>>(new Map());

  async function expandCitation(citation: Citation): Promise<{ text: string; source: "passage" | "page" }> {
    const sourceId = citation.document_id || documentId;
    try {
      const full = await client.getPassage(sourceId, citation.passage_id);
      if (full.excerpt.trim().length > citation.excerpt.trim().length && !full.excerpt.trim().endsWith("…")) {
        return { text: full.excerpt, source: "passage" };
      }
    } catch {
      // The PDF remains available while an older API deployment is in service.
    }
    if (!pdfForTextRef.current.has(sourceId)) {
      const pending = (async () => {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
        const bytes = await client.getPdf(sourceId);
        return pdfjs.getDocument({ data: new Uint8Array(bytes).slice() }).promise;
      })().catch((err) => { pdfForTextRef.current.delete(sourceId); throw err; });
      pdfForTextRef.current.set(sourceId, pending);
    }
    const pdf = await pdfForTextRef.current.get(sourceId)!;
    const page = await pdf.getPage(citation.pdf_page);
    const content = await page.getTextContent();
    const text = content.items.map((item) => "str" in item ? item.str : "").filter(Boolean).join(" ").trim();
    if (!text) throw new Error("No extractable text on this PDF page");
    return { text, source: "page" };
  }

  function showCitation(citation: Citation) {
    setSelected(citation);
    if (window.matchMedia("(max-width: 1050px)").matches) {
      requestAnimationFrame(() => pdfColumnRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
    }
  }

  useEffect(() => {
    if (!session) return;
    const history = loadHistory(session.user.id, documentId);
    const found = history.find((item) => item.id === turnId) ?? null;
    setAnsweredTurns(history.filter((item) => item.status === "ok" && item.answer).reverse());
    setTurn(found);
    setSelected(found?.answer?.citations[0] ?? null);
    setSourceDocs({});
    setLoaded(true);
  }, [documentId, session, turnId]);

  useEffect(() => {
    void client.getDocument(documentId).then(setDoc).catch(async (err) => setError(await guard(err)));
  }, [client, documentId, guard]);

  useEffect(() => {
    const ids = [...new Set(turn?.answer?.citations.map((citation) => citation.document_id || documentId) || [])];
    if (!ids.length) return;
    let active = true;
    void Promise.all(ids.map(async (id) => [id, await client.getDocument(id)] as const))
      .then((entries) => { if (active) setSourceDocs(Object.fromEntries(entries)); })
      .catch(async (err) => { if (active) setError(await guard(err)); });
    return () => { active = false; };
  }, [client, documentId, guard, turn]);

  const back = `/chat/${documentId}`;
  const restrictedSample = false;
  return <div className="page evidence-page">
    <div className="chat-heading">
      <div>
        <p className="eyebrow"><Link href={back}>Back to questions</Link> <span aria-hidden="true">›</span> Evidence</p>
        <h1>{restrictedSample ? "Evidence" : "Evidence and PDF"}</h1>
        <p>{restrictedSample ? "Check the cited page references and short excerpts for this answer." : "Check the passages and original page for this answer."}</p>
      </div>
      <Link className="ghost" href={back}>Back to questions</Link>
    </div>
    {error ? <p className="error-card" role="alert">{error}</p> : null}
    {answeredTurns.length > 0 ? <div className="evidence-question-picker">
      <label htmlFor="evidence-question-select">Choose a question to view its answer and evidence</label>
      <MotionSelect id="evidence-question-select" label="Choose a question" value={turnId}
        options={answeredTurns.map((item, index) => ({
          value: item.id,
          label: `${answeredTurns.length - index}. ${item.question} · ${item.answer!.answer.replace(/[#*_|\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 90)}${item.answer!.answer.length > 90 ? "…" : ""}`,
        }))}
        onChange={(id) => router.push(`/chat/${documentId}/evidence/${id}`)} />
    </div> : null}
    {!loaded ? <p className="status">Loading evidence…</p> : !turn?.answer ? <div className="empty">This answer is not available in this browser. <Link href={back}>Return to the questions</Link>.</div> : <>
      <section className="evidence-answer-summary" aria-label="Selected answer">
        <p className="eyebrow">QUESTION</p>
        <h2>{turn.question}</h2>
        <time className="answer-time" dateTime={turn.answeredAt || turn.createdAt} title={turn.answeredAt ? "Answer generated" : "Question asked"}>
          {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(turn.answeredAt || turn.createdAt))}
        </time>
        {typeof turn.durationMs === "number" ? <span className="answer-duration">{turn.answer.reused_answer ? "Retrieved" : "Generated"} in {(turn.durationMs / 1000).toFixed(1)}s</span> : null}
        {isWithheldAnswer(turn.answer) ? <p>The model claimed support without a valid citation, so this answer is withheld.</p> : <AnswerContent text={turn.answer.answer} />}
      </section>
      <div className="evidence-workspace">
        <section className="evidence-citations" aria-label="Cited passages">
          <div className="section-heading"><h2>Cited passages</h2><span>{turn.answer.citations.length} from {new Set(turn.answer.citations.map((citation) => citation.document_id || documentId)).size} PDF(s)</span></div>
          <CitationPanel key={turn.id} answer={turn.answer} question={turn.question} filename={doc?.filename || "document.pdf"} filenames={Object.fromEntries(Object.entries(sourceDocs).map(([id, source]) => [id, source.filename]))} sampleMode={restrictedSample} selected={selected} onSelect={showCitation} onExpand={restrictedSample ? undefined : expandCitation} />
        </section>
        {!restrictedSample ? <div className="evidence-pdf-column" ref={pdfColumnRef}>
          {selected ? <div className="pdf-panel"><PdfViewer key={selected.document_id || documentId} documentId={selected.document_id || documentId} filename={selected.document_id ? (sourceDocs[selected.document_id]?.filename || "Loading source PDF…") : (doc?.filename || "document.pdf")} page={selected.pdf_page} client={client} large /></div> : <p className="empty">This answer has no cited PDF page to display.</p>}
        </div> : null}
      </div>
    </>}
  </div>;
}
