"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { EmptyState } from "@/components/EmptyState";
import { AnswerContent } from "@/components/AnswerContent";
import { MotionSelect } from "@/components/MotionSelect";
import { StatusBadge } from "@/components/StatusBadge";
import { getClient } from "@/lib/api";
import { isWithheldAnswer, type Document, type QuestionPreview } from "@/lib/api/types";
import { useAuth } from "@/lib/auth/AuthProvider";
import { useApiGuard } from "@/lib/auth/useApiGuard";
import { loadHistory, saveHistory, type ChatTurn } from "@/lib/chat/history";
import { buildAnswersText } from "@/lib/chat/export";
import { ANSWER_LANGUAGES, SORTED_LANGUAGE_OPTIONS, loadAnswerLanguage, saveAnswerLanguage, loadQuestionLanguage, saveQuestionLanguage, type AnswerLanguage } from "@/lib/chat/answer-language";
import { sampleQuestionsFor } from "@/lib/chat/sample-questions";
import { DOCUMENT_POLL_MS, MAX_QUESTION_CHARS, MIN_QUESTION_CHARS } from "@/lib/config";
import { validateQuestion } from "@/lib/pdf/validate";

export function ChatWorkspace({ documentId }: { documentId: string }) {
  const { getAccessToken, session } = useAuth();
  const client = useMemo(() => getClient(getAccessToken), [getAccessToken]);
  const guard = useApiGuard();
  const userId = session?.user.id || "anon";
  const [doc, setDoc] = useState<Document | null>(null);
  const [availableDocs, setAvailableDocs] = useState<Document[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([documentId]);
  const [turns, setTurns] = useState<ChatTurn[] | null>(null);
  const [question, setQuestion] = useState("");
  const [answerLanguage, setAnswerLanguage] = useState<AnswerLanguage>("en");
  const [questionLanguage, setQuestionLanguage] = useState<AnswerLanguage>("en");
  const [preview, setPreview] = useState<QuestionPreview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [waitSeconds, setWaitSeconds] = useState(0);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [voiceReviewPending, setVoiceReviewPending] = useState(false);
  const [voiceDetectedLanguage, setVoiceDetectedLanguage] = useState<string | null>(null);
  const [selectedAnswers, setSelectedAnswers] = useState<string[]>([]);
  const [exportMode, setExportMode] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordTimerRef = useRef<number | null>(null);

  const visibleTurns = turns ?? [];
  const newestFirstTurns = [...visibleTurns].reverse();
  const completedTurns = visibleTurns.filter((turn) => turn.answer);
  const restrictedSample = false;
  const selectedDocs = selectedIds.map((id) => availableDocs.find((item) => item.id === id) || (doc?.id === id ? doc : null)).filter((item): item is Document => item !== null);
  const activeDoc = selectedDocs[0] || doc;

  function downloadSelectedAnswers() {
    const chosen = completedTurns.filter((turn) => selectedAnswers.includes(turn.id));
    if (!chosen.length) return;
    const content = buildAnswersText(doc?.title || "PDF answers", chosen);
    const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `PagesQ-answers-${(doc?.title || "document").replace(/[^\p{L}\p{N}-]+/gu, "-").slice(0, 50)}.txt`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    setExportMode(false);
    setSelectedAnswers([]);
  }
  const waitingNotes = [
    "PagesQ first checks whether this question was answered before.",
    "For new questions, PagesQ searches passages in the selected PDFs.",
    restrictedSample ? "If support is found, you can check short cited excerpts and page numbers." : "If support is found, you can open the cited PDF pages.",
  ];

  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    const timer = window.setInterval(() => setWaitSeconds(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [busy]);

  useEffect(() => () => {
    if (recordTimerRef.current !== null) window.clearTimeout(recordTimerRef.current);
    const recorder = recorderRef.current;
    if (recorder && recorder.state !== "inactive") {
      recorder.onstop = null;
      recorder.stop();
      recorder.stream.getTracks().forEach((track) => track.stop());
    }
  }, []);

  async function startRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("This browser cannot record audio. Please type your question instead.");
      return;
    }
    const mimeType = ["audio/webm", "audio/ogg", "audio/mp4"].find((type) => MediaRecorder.isTypeSupported(type));
    if (!mimeType) {
      setError("This browser has no supported recording format. Please type your question instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const recorder = new MediaRecorder(stream, { mimeType });
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = () => {
        stream.getTracks().forEach((track) => track.stop());
        setRecording(false);
        if (recordTimerRef.current !== null) window.clearTimeout(recordTimerRef.current);
        const blob = new Blob(chunks, { type: mimeType });
        if (!blob.size) { setError("No speech was recorded. Please try again."); return; }
        if (blob.size > 1_000_000) { setError("Recording is too large. Try a shorter question."); return; }
        setTranscribing(true);
        const extension = mimeType.split("/")[1];
        void client.transcribeQuestion(selectedIds[0] || documentId, new File([blob], `question.${extension}`, { type: mimeType }), questionLanguage)
          .then((result) => { setQuestion(result.text); setPreview(null); setVoiceDetectedLanguage(result.detected_language); setVoiceReviewPending(true); setError(""); })
          .catch(async (err) => setError(await guard(err)))
          .finally(() => setTranscribing(false));
      };
      recorder.start();
      setError("");
      setRecording(true);
      recordTimerRef.current = window.setTimeout(() => {
        if (recorder.state === "recording") recorder.stop();
      }, 60_000);
    } catch {
      setError("Microphone access was not available. Please allow it or type your question.");
    }
  }

  function stopRecording() {
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  useEffect(() => {
    setTurns(loadHistory(userId, documentId));
    const requested = new URLSearchParams(window.location.search).get("pdfs")?.split(",").filter(Boolean) || [];
    setSelectedIds(requested.length ? [...new Set(requested)].slice(0, 5) : [documentId]);
  }, [documentId, userId]);

  useEffect(() => {
    void client.listDocuments().then((next) => {
      setAvailableDocs(next);
      setSelectedIds((ids) => {
        const valid = ids.filter((id) => next.some((item) => item.id === id && item.status === "ready")).slice(0, 5);
        return valid.length ? valid : [documentId];
      });
    }).catch(() => setAvailableDocs([]));
  }, [client, documentId]);

  useEffect(() => {
    setAnswerLanguage(loadAnswerLanguage(userId));
    setQuestionLanguage(loadQuestionLanguage(userId));
  }, [userId]);

  useEffect(() => {
    if (turns === null) return;
    saveHistory(userId, documentId, turns);
  }, [documentId, turns, userId]);

  const loadDoc = useCallback(async () => {
    const next = await client.getDocument(documentId);
    setDoc(next);
    setError("");
  }, [client, documentId]);

  useEffect(() => {
    void loadDoc().catch(async (err) => setError(await guard(err)));
  }, [guard, loadDoc]);

  useEffect(() => {
    if (!doc || (doc.status !== "queued" && doc.status !== "processing")) return;
    const timer = window.setInterval(() => {
      void loadDoc().catch(async (err) => setError(await guard(err)));
    }, DOCUMENT_POLL_MS);
    return () => window.clearInterval(timer);
  }, [doc, guard, loadDoc]);

  async function ask() {
    if (voiceReviewPending && voiceDetectedLanguage && voiceDetectedLanguage !== questionLanguage) {
      setError(`Your recording sounds like ${ANSWER_LANGUAGES[voiceDetectedLanguage as AnswerLanguage] || "another language"}. Select that question language or record again.`);
      return;
    }
    if (voiceReviewPending) {
      const check = validateQuestion(question, MIN_QUESTION_CHARS, MAX_QUESTION_CHARS);
      if (!check.ok) { setError(check.message); return; }
      setVoiceReviewPending(false);
      setError("");
      return;
    }
    const check = validateQuestion(question, MIN_QUESTION_CHARS, MAX_QUESTION_CHARS);
    if (!check.ok) {
      setError(check.message);
      return;
    }
    if (!selectedIds.length || selectedDocs.length !== selectedIds.length || selectedDocs.some((item) => item.status !== "ready")) {
      setError("Select at least one ready PDF before asking.");
      return;
    }
    if (questionLanguage !== "en" && (!preview || preview.original_question !== question.trim()
        || preview.question_language !== questionLanguage || !preview.preview_token)) {
      setBusy(true);
      setPreparing(true);
      setError("");
      try {
        const prepared = await client.prepareQuestion(selectedIds[0], question.trim(), questionLanguage);
        setPreview(prepared);
        if (prepared.needs_clarification && !prepared.language_warning) setError("Please clarify or reword your question, then review it again.");
      } catch (err) {
        setError(await guard(err));
      } finally {
        setBusy(false);
        setPreparing(false);
      }
      return;
    }
    const turn: ChatTurn = {
      id: crypto.randomUUID(),
      question: question.trim(),
      answer_language: answerLanguage,
      documentIds: [...selectedIds],
      createdAt: new Date().toISOString(),
      status: "pending",
    };
    setTurns((prev) => [...(prev ?? []), turn]);
    setBusy(true);
    setWaitSeconds(0);
    setError("");
    const answerStartedAt = performance.now();
    try {
      const result = selectedIds.length > 1
        ? await client.chatMultiple(selectedIds, question.trim(), answerLanguage, questionLanguage, preview?.preview_token ?? null)
        : await client.chat(selectedIds[0], question.trim(), answerLanguage, questionLanguage, preview?.preview_token ?? null);
      const answer = selectedIds.length === 1 && selectedIds[0] !== documentId
        ? { ...result, citations: result.citations.map((citation) => ({ ...citation, document_id: selectedIds[0] })) }
        : result;
      setTurns((prev) =>
        (prev ?? []).map((item) => (item.id === turn.id ? { ...item, status: "ok" as const, answer, answeredAt: new Date().toISOString(), durationMs: Math.round(performance.now() - answerStartedAt) } : item)),
      );
      window.dispatchEvent(new CustomEvent("bookrag-evidence-ready", { detail: { userId, documentId, turnId: turn.id } }));
      setQuestion("");
      setPreview(null);
    } catch (err) {
      const message = await guard(err);
      setTurns((prev) =>
        (prev ?? []).map((item) =>
          item.id === turn.id ? { ...item, status: "error" as const, error: message } : item,
        ),
      );
      setError(message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page chat-page">
      <div className="chat-heading">
        <div>
          <p className="eyebrow"><Link href="/library">Library</Link> <span aria-hidden="true">›</span> {doc?.title || "PDF"}</p>
          <h1>Ask your book</h1>
          <p>Get an answer grounded in the PDFs you select.</p>
        </div>
        <Link className="ghost" href="/library">View library</Link>
      </div>
      <div className="chat-document-label" aria-label="PDFs selected for this question">
        <span className="chat-document-icon" aria-hidden="true">▤</span>
        <span className="chat-document-copy"><small className="eyebrow">YOU ARE ASKING ABOUT</small><strong>{selectedDocs.map((item) => item.title).join(" + ") || "Loading PDF…"}</strong><small>{selectedDocs.map((item) => item.filename).join(" · ")}</small></span>
        {activeDoc ? <StatusBadge status={activeDoc.status} /> : null}
        <Link className="chat-change-book" href="/library">Change book</Link>
      </div>

      <div className="chat-desk">
        <main className="chat-main">
          <div className="section-heading"><h2>Ask a question</h2><span>{selectedIds.length} {selectedIds.length === 1 ? "PDF" : "PDFs"} selected</span></div>
          {availableDocs.some((item) => item.id !== documentId && item.status === "ready") ? <fieldset className="multi-pdf-picker" disabled={busy || recording || transcribing}>
            <legend>Answer from selected PDFs</legend>
            <p>Choose one to five PDFs. Answers use only the PDFs checked here.</p>
            {availableDocs.filter((item) => item.status === "ready").map((item) => (
              <label key={item.id}><input type="checkbox" checked={selectedIds.includes(item.id)}
                disabled={selectedIds.includes(item.id) ? selectedIds.length === 1 : selectedIds.length >= 5}
                onChange={(event) => { setSelectedIds((ids) => event.target.checked ? [...ids, item.id] : ids.filter((id) => id !== item.id)); setPreview(null); }} /> {item.title}</label>
            ))}
          </fieldset> : null}
          <p className="language-choice-intro">Choose the language for your question and the language you want for the answer.</p>
          <div className="question-language-row">
            <div className="answer-language-picker">
              <label htmlFor="question-language">Question language</label>
              <MotionSelect id="question-language" label="Question language" value={questionLanguage} disabled={busy || recording || transcribing}
                options={SORTED_LANGUAGE_OPTIONS} onChange={(value) => {
                const next = value as AnswerLanguage;
                setQuestionLanguage(next);
                saveQuestionLanguage(userId, next);
                setPreview(null);
                setError("");
              }} />
            </div>
          <div className="answer-language-picker">
            <label htmlFor="answer-language">Answer language</label>
            <MotionSelect id="answer-language" label="Answer language" value={answerLanguage} disabled={busy || recording || transcribing}
              options={SORTED_LANGUAGE_OPTIONS} onChange={(value) => {
              const next = value as AnswerLanguage;
              setAnswerLanguage(next);
              saveAnswerLanguage(userId, next);
            }} />
          </div>
          </div>
          <p className="answer-language-note">For another question language, type its words using English letters or its own script. Review the script and English meaning before asking.</p>
          {activeDoc?.status === "ready" ? <section className="sample-questions" aria-label="Questions to try">
            <h3>Questions to try</h3>
            <p>Try one of these questions about {activeDoc.title}, or write your own below.</p>
            <ul>{sampleQuestionsFor(activeDoc).map((example) => <li key={example}><button type="button" disabled={busy || recording || transcribing} onClick={() => { setQuestion(example); setPreview(null); setError(""); }}>{example}</button></li>)}</ul>
          </section> : null}
          <div className="ask-row">
            <textarea
              value={question}
              maxLength={MAX_QUESTION_CHARS}
              disabled={busy || recording || transcribing || activeDoc?.status !== "ready"}
              placeholder={activeDoc?.status === "ready" ? "What do the selected PDFs say about…?" : "The PDF must finish processing before you can ask"}
              onChange={(e) => { setQuestion(e.target.value); setPreview(null); setVoiceDetectedLanguage(null); setError(""); }}
              onKeyDown={(e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") void ask(); }}
              aria-label="Question"
            />
            <button type="button" onClick={() => void ask()} disabled={busy || recording || transcribing || activeDoc?.status !== "ready" || Boolean(preview?.needs_clarification && preview.original_question === question.trim() && preview.question_language === questionLanguage)} aria-label={voiceReviewPending ? "Confirm transcript" : questionLanguage !== "en" && !preview?.preview_token ? "Review question" : "Ask"}>{voiceReviewPending ? "Confirm text" : questionLanguage !== "en" && !preview?.preview_token ? "Review" : "Ask"} <span aria-hidden="true">→</span></button>
          </div>
          <div className="voice-question-row">
            <button type="button" className={`ghost voice-record-button${recording ? " is-recording" : ""}${transcribing ? " is-transcribing" : ""}`} onClick={recording ? stopRecording : () => void startRecording()}
              disabled={busy || transcribing || activeDoc?.status !== "ready"} aria-label={recording ? "Stop recording" : "Record question"}>
              <span className="voice-record-icon" aria-hidden="true">{recording ? <span className="voice-stop-icon" /> : transcribing ? <span className="voice-spinner" /> : <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M3 10v4M7 7v10M11 4v16M15 8v8M19 5v14M23 10v4" /></svg>}</span>
              {recording ? "Stop recording" : transcribing ? "Transcribing" : "Record question"}
            </button>
            <span role="status">{recording ? "Listening now · up to 60 seconds" : transcribing ? "Turning speech into text…" : voiceReviewPending ? "Check the transcript, then confirm the text." : "Speak your question, then review the text."}</span>
          </div>
          {voiceReviewPending ? <div className="voice-review" role="region" aria-label="Recorded question review">
            <strong>Check your recorded question</strong>
            <p>{voiceDetectedLanguage && voiceDetectedLanguage !== questionLanguage
              ? `This sounds like ${ANSWER_LANGUAGES[voiceDetectedLanguage as AnswerLanguage] || "another language"}, but ${ANSWER_LANGUAGES[questionLanguage]} is selected. Change the question language or record again.`
              : "Edit the text above if anything was heard incorrectly. Press Confirm text to continue. Your question will not be sent yet."}</p>
          </div> : null}
          {preview ? <div className="question-preview" role="region" aria-label="Question review">
            <strong>Check what PagesQ understood</strong>
            {preview.language_warning ? <p className="language-warning">{preview.language_warning}</p> : <>
              <p><span>{ANSWER_LANGUAGES[questionLanguage]} script</span><br />{preview.native_script || "Unclear"}</p>
              <p><span>Is this what you meant? (English meaning)</span><br />{preview.english_meaning || "Unclear"}</p>
            </>}
            {preview.needs_clarification ? !preview.language_warning && <p>Please edit your question and review again.</p>
              : <p>Correct? Press Ask. To change it, edit your original question above.</p>}
          </div> : null}
          {preparing ? <p className="status" role="status">Preparing the script and English meaning for your review…</p> : busy ? (
            <div className="answer-wait" role="status" aria-live="polite">
              <span className="answer-wait-animation" aria-hidden="true"><i /><i /><i /></span>
              <div className="answer-wait-copy">
                <strong>Finding your answer</strong>
                <span>{waitingNotes[Math.floor(waitSeconds / 5) % waitingNotes.length]}</span>
              </div>
            </div>
          ) : question.trim().length > 0 && question.trim().length < MIN_QUESTION_CHARS ? (
            <p className="status">{MIN_QUESTION_CHARS - question.trim().length} more characters needed.</p>
          ) : null}
          {error ? <p className="error-card" role="alert">{error}</p> : null}

          <div className="section-heading answers-heading"><h2>Answers</h2><span>{visibleTurns.length} {visibleTurns.length === 1 ? "question" : "questions"}</span></div>
          {completedTurns.length ? <div className="answer-export-controls">
            {!exportMode ? <button type="button" onClick={() => setExportMode(true)}>Download questions and answers</button> : <>
              <span>Select the answers you want to save.</span>
              <div className="answer-export-actions">
                <button type="button" onClick={() => setSelectedAnswers(completedTurns.map((turn) => turn.id))}>Select all</button>
                <button type="button" onClick={downloadSelectedAnswers} disabled={!selectedAnswers.length}>Download selected ({selectedAnswers.length})</button>
                <button type="button" onClick={() => { setExportMode(false); setSelectedAnswers([]); }}>Cancel</button>
              </div>
            </>}
          </div> : null}
          <div className="history">
            {visibleTurns.length === 0 ? <EmptyState title="No questions yet">{restrictedSample ? "Ask a question about this book. Select Evidence on an answer to check short excerpts and page numbers." : "Ask a question about this PDF. Select Evidence on an answer to check its passages and PDF pages."}</EmptyState> : null}
            {newestFirstTurns.map((turn, index) => (
              <article key={turn.id} className="turn-card">
                {exportMode && turn.answer ? <label className="answer-export-select"><input type="checkbox" checked={selectedAnswers.includes(turn.id)} onChange={(event) => setSelectedAnswers((current) => event.target.checked ? [...current, turn.id] : current.filter((id) => id !== turn.id))} /> Include this answer</label> : null}
                <div className="turn-question"><span className="turn-number">Question {visibleTurns.length - index}</span><h3>{turn.question}</h3></div>
                {turn.status === "pending" ? <div className="turn-pending">Answer in progress · Please keep this page open.</div> : null}
                {turn.status === "error" ? <div className="error-card">{turn.error}</div> : null}
                {turn.answer ? (
                  <div className="answer-card">
                    <div className="answer-topline">
                      <span>{ANSWER_LANGUAGES[turn.answer.answer_language ?? turn.answer_language ?? "en"]}</span>
                      {turn.answer.reused_answer ? <span className="badge idle">Previously answered</span> : null}
                      {typeof turn.durationMs === "number" ? <span className="answer-duration">{turn.answer.reused_answer ? "Retrieved" : "Generated"} in {(turn.durationMs / 1000).toFixed(1)}s</span> : null}
                      <time dateTime={turn.answeredAt || turn.createdAt} title={turn.answeredAt ? "Answer generated" : "Question asked"}>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(turn.answeredAt || turn.createdAt))}
                      </time>
                    </div>
                    {isWithheldAnswer(turn.answer) ? <p className="answer-text">The model claimed support without a valid citation, so this answer is withheld.</p> : <AnswerContent text={turn.answer.answer} />}
                    <div className="answer-evidence-action"><Link href={`/chat/${documentId}/evidence/${turn.id}`}>{restrictedSample ? "View cited excerpts" : "View evidence and PDF"} <span aria-hidden="true">→</span></Link></div>
                  </div>
                ) : null}
              </article>
            ))}
          </div>
        </main>

      </div>
    </div>
  );
}
