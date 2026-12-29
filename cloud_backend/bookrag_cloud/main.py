from __future__ import annotations

import hashlib
import logging
import re
import time
from uuid import UUID, uuid4

from fastapi import Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from psycopg import Error as DatabaseError

from .config import settings
from .answer_language import AnswerLanguage, LANGUAGE_NAMES, REFUSALS, answer_pipeline_version, script_language
from .providers import HostedModels, ProviderError, ProviderUncertainCharge
from .question_match import canonicalize_question, question_signature
from .repository import AnswerBusy, DuplicateDocument, Repository, UsageLimitReached
from .retrieval import bm25_top, cover_selected_sources, fuse
from .schemas import Answer, ChatRequest, MultiChatRequest, Citation, Document, Timings, Usage, QuestionPreviewRequest, QuestionPreview
from .question_preview import sign_preview, verify_preview
from .security import verify_access_token
from .storage import PrivateStorage, StorageError


def _citations_from_saved(raw) -> list[Citation]:
    rows = raw if isinstance(raw, list) else []
    return [Citation.model_validate(item) for item in rows]


def _find_exact_saved_answer(repo: Repository, owner: UUID, document_id: UUID, question: str,
                             document_sha256: str, language: AnswerLanguage = "en") -> dict | None:
    """Indexed lookup of the strict canonical key. No scan and no model call."""
    return repo.find_exact_saved_answer(
        owner, document_id, canonicalize_question(question), document_sha256, answer_pipeline_version(language),
    )


def _usage_from_provider(usage: dict | None) -> tuple[int, int]:
    raw = usage or {}
    inp = int(raw.get("input_tokens") or raw.get("prompt_tokens") or 0)
    out = int(raw.get("output_tokens") or raw.get("completion_tokens") or 0)
    return inp, out


def _estimate_usd(embed_tokens: int, rerank_tokens: int, input_tokens: int, output_tokens: int) -> float:
    return round((embed_tokens * .12 + rerank_tokens * .05 + input_tokens * 2 + output_tokens * 10) / 1_000_000, 6)


def _answer_from_saved(row: dict, *, reused: bool, search_ms: int = 0, rerank_ms: int = 0,
                       answer_ms: int = 0, usage: Usage | None = None,
                       language: AnswerLanguage = "en") -> Answer:
    return Answer(
        answer=row["answer_text"],
        enough_evidence=bool(row["enough_evidence"]),
        evidence_status=row["evidence_status"],
        citations=_citations_from_saved(row["citations"]),
        timings_ms=Timings(search=search_ms, rerank=rerank_ms, answer=answer_ms),
        usage=usage or Usage(),
        reused_answer=reused,
        answer_language=language,
    )


def get_repo() -> Repository:
    return Repository(settings().database_url)


def get_storage() -> PrivateStorage:
    return PrivateStorage(settings())


def get_models() -> HostedModels:
    return HostedModels(settings())


def _configured_sample(configured: str, expected_digest: str) -> UUID | None:
    configured = configured.strip()
    expected_digest = expected_digest.strip().lower()
    if not configured or len(expected_digest) != 64 or any(ch not in "0123456789abcdef" for ch in expected_digest):
        return None
    try:
        return UUID(configured)
    except ValueError:
        logger.error("Invalid shared sample document ID; sample disabled")
        return None


def _sample_id() -> UUID | None:
    cfg = settings()
    return _configured_sample(cfg.guest_sample_document_id, cfg.guest_sample_sha256)


def _sample_digests() -> dict[UUID, str]:
    cfg = settings()
    result: dict[UUID, str] = {}
    first = _sample_id()
    if first:
        result[first] = cfg.guest_sample_sha256.strip().lower()
    second = _configured_sample(cfg.guest_second_sample_document_id, cfg.guest_second_sample_sha256)
    if second:
        result[second] = cfg.guest_second_sample_sha256.strip().lower()
    return result


def _approved_sample(row: dict) -> bool:
    return row["sha256"].lower() == _sample_digests().get(row["id"])


# Only these two approved demo editions may expose their PDF pages to guests.
VIEWABLE_SAMPLE_SHA256 = frozenset({
    "bd88fadccbb3554ee220d92ebfbc1d4fc3674c217fa223868bb8408aefe37a60",  # AM systems
    "d90b9ab35534421205cf396e1262fcc8ce3a1a2467233e1c89ab7e9cddc9ae4f",  # Bhagavad Gita
})


def _is_guest(request: Request | None) -> bool:
    return getattr(getattr(request, "state", None), "is_guest", False) is True


def _readable_document(repo: Repository, owner: UUID, document_id: UUID, *, is_guest: bool) -> dict | None:
    """Private documents plus explicitly configured, verified guest samples."""
    if document_id in _sample_digests():
        if not is_guest:
            return None
        sample = repo.ready_sample_document(document_id)
        if sample and _approved_sample(sample):
            return dict(sample, is_sample=True)
        return None
    row = repo.document(owner, document_id)
    if row:
        return dict(row, is_sample=False)
    return None


def _sample_excerpt(text: str, question: str, answer_text: str) -> str:
    """Send a brief source excerpt, never the complete passage, to sample guests."""
    words = list(re.finditer(r"\S+", text))
    if not words:
        return ""
    terms = {w.lower() for w in re.findall(r"[\w]+", question + " " + answer_text) if len(w) >= 4}
    best_start, best_score = 0, -1
    window = 35
    for start in range(max(1, len(words) - window + 1)):
        candidate = text[words[start].start():words[min(start + window - 1, len(words) - 1)].end()]
        score = len(terms.intersection(w.lower() for w in re.findall(r"[\w]+", candidate)))
        if score > best_score:
            best_start, best_score = start, score
    selected = text[words[best_start].start():words[min(best_start + window - 1, len(words) - 1)].end()]
    selected = selected[:280].rstrip()
    return ("…" if best_start else "") + selected + ("…" if len(text) > words[min(best_start + window - 1, len(words) - 1)].end() else "")


def _sample_answer_view(answer: Answer, question: str) -> Answer:
    return answer.model_copy(update={"citations": [
        citation.model_copy(update={"excerpt": _sample_excerpt(citation.excerpt, question, answer.answer)})
        for citation in answer.citations
    ]})


app = FastAPI(title="BookRAG Cloud API", version="1.0.0", docs_url="/api/v1/docs", openapi_url="/api/v1/openapi.json")
logger = logging.getLogger(__name__)
app.add_middleware(CORSMiddleware, allow_origins=settings().origins(), allow_credentials=False,
                   allow_methods=["GET", "POST", "DELETE"], allow_headers=["Authorization", "Content-Type"])


@app.middleware("http")
async def reject_large_declared_upload(request: Request, call_next):
    if request.method == "POST" and request.url.path == "/api/v1/documents":
        declared = request.headers.get("content-length")
        if declared:
            try:
                if int(declared) > settings().max_pdf_bytes + 64 * 1024:
                    return JSONResponse(status_code=413, content={"error": {"code": "http_413", "message": "PDF is too large"}})
            except ValueError:
                return JSONResponse(status_code=400, content={"error": {"code": "invalid_request", "message": "Invalid request length"}})
    return await call_next(request)


@app.exception_handler(HTTPException)
async def http_error(_request: Request, exc: HTTPException):
    message = exc.detail if isinstance(exc.detail, str) else "Request failed"
    return JSONResponse(status_code=exc.status_code, content={"error": {"code": f"http_{exc.status_code}", "message": message}})


@app.exception_handler(RequestValidationError)
async def validation_error(_request: Request, _exc: RequestValidationError):
    return JSONResponse(status_code=400, content={"error": {"code": "invalid_request", "message": "Please check the request fields"}})


@app.get("/api/v1/health")
def health():
    return {"status": "ok"}


@app.get("/api/v1/me")
def me(owner: UUID = Depends(verify_access_token), repo: Repository = Depends(get_repo)):
    return {"user_id": owner, "daily_questions_used": repo.count_today(owner, "question"),
            "daily_uploads_used": repo.count_today(owner, "upload")}


@app.post("/api/v1/documents", status_code=202)
async def upload_document(response: Response, file: UploadFile = File(...), title: str | None = Form(None),
                          owner: UUID = Depends(verify_access_token), repo: Repository = Depends(get_repo),
                          storage: PrivateStorage = Depends(get_storage)):
    cfg = settings()
    name = (file.filename or "document.pdf").split("/")[-1].split("\\")[-1]
    name = "".join(ch for ch in name if ch.isprintable()).strip()[:255]
    if not name.lower().endswith(".pdf"):
        raise HTTPException(400, "Choose a PDF file")
    data = await file.read(cfg.max_pdf_bytes + 1)
    if len(data) > cfg.max_pdf_bytes:
        raise HTTPException(413, "PDF is too large")
    if not data.startswith(b"%PDF-"):
        raise HTTPException(400, "File is not a valid PDF")
    digest = hashlib.sha256(data).hexdigest()
    existing = repo.find_active_document_by_digest(owner, digest)
    if existing:
        response.status_code = 200
        return {"document": Document.model_validate(existing), "already_exists": True}
    if repo.count_today(owner, "upload") >= cfg.daily_upload_limit:
        raise HTTPException(429, "Daily PDF upload limit reached")
    document_id = uuid4()
    path = f"{owner}/{document_id}/source.pdf"
    safe_title = "".join(ch for ch in (title or name[:-4]) if ch.isprintable()).strip()[:180]
    if not safe_title:
        raise HTTPException(400, "A title is required")
    try:
        storage.upload(path, data)
        row = repo.create_document(owner, document_id, safe_title, name[:255], path,
                                   digest, cfg.daily_upload_limit)
    except StorageError:
        raise HTTPException(503, "PDF storage is temporarily unavailable") from None
    except UsageLimitReached:
        try:
            storage.delete(path)
        except StorageError:
            pass
        raise HTTPException(429, "Daily PDF upload limit reached") from None
    except DuplicateDocument as duplicate:
        try:
            storage.delete(path)
        except StorageError:
            pass
        response.status_code = 200
        return {"document": Document.model_validate(duplicate.document), "already_exists": True}
    except Exception:
        try:
            storage.delete(path)
        except StorageError:
            pass  # Private orphan can be cleaned by an operator; never expose it to another user.
        raise
    return {"document": Document.model_validate(row)}


@app.get("/api/v1/documents")
def list_documents(request: Request, owner: UUID = Depends(verify_access_token), repo: Repository = Depends(get_repo)):
    sample_ids = _sample_digests()
    rows = [dict(row, is_sample=False) for row in repo.list_documents(owner) if row["id"] not in sample_ids]
    if _is_guest(request):
        samples = []
        for sample_id in sample_ids:
            sample = repo.ready_sample_document(sample_id)
            if sample and _approved_sample(sample):
                samples.append(dict(sample, is_sample=True))
        rows = samples + rows
    return {"documents": [Document.model_validate(row) for row in rows]}


@app.get("/api/v1/documents/{document_id}")
def get_document(document_id: UUID, request: Request, owner: UUID = Depends(verify_access_token), repo: Repository = Depends(get_repo)):
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    return {"document": Document.model_validate(row)}


@app.get("/api/v1/documents/{document_id}/passages/{passage_id}")
def get_passage(document_id: UUID, passage_id: UUID, request: Request,
                owner: UUID = Depends(verify_access_token), repo: Repository = Depends(get_repo)):
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    if row.get("is_sample") and row["sha256"].lower() not in VIEWABLE_SAMPLE_SHA256:
        raise HTTPException(403, "Full passages are not available for this shared sample")
    passage = repo.passage(row["owner_id"], document_id, passage_id)
    if not passage:
        raise HTTPException(404, "Passage not found")
    return JSONResponse({"passage_id": str(passage["id"]), "pdf_page": passage["pdf_page"],
                         "excerpt": passage["text"]}, headers={"Cache-Control": "private, no-store"})


@app.get("/api/v1/documents/{document_id}/pdf")
def get_document_pdf(document_id: UUID, request: Request, owner: UUID = Depends(verify_access_token),
                     repo: Repository = Depends(get_repo), storage: PrivateStorage = Depends(get_storage)):
    """Return a private PDF only after token verification and owner-scoped lookup."""
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    if row.get("is_sample") and row["sha256"].lower() not in VIEWABLE_SAMPLE_SHA256:
        raise HTTPException(403, "PDF pages are not available for this shared sample")
    try:
        data = storage.download(row["storage_path"])
    except StorageError:
        raise HTTPException(503, "PDF is temporarily unavailable") from None
    if not data.startswith(b"%PDF-"):
        raise HTTPException(503, "PDF is temporarily unavailable")
    return Response(content=data, media_type="application/pdf", headers={
        "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline; filename=\"document.pdf\"",
    })


@app.delete("/api/v1/documents/{document_id}", status_code=204)
def delete_document(document_id: UUID, owner: UUID = Depends(verify_access_token),
                    repo: Repository = Depends(get_repo), storage: PrivateStorage = Depends(get_storage)):
    if document_id in _sample_digests():
        raise HTTPException(403, "The demo PDF cannot be removed")
    row = repo.document(owner, document_id)
    if not row:
        raise HTTPException(404, "Document not found")
    try:
        with repo.answer_lock(owner, document_id):
            row = repo.document(owner, document_id)
            if not row:
                raise HTTPException(404, "Document not found")
            # A cache purge must succeed before deleting the irreplaceable PDF bytes.
            repo.delete_saved_answers(owner, document_id)
            try:
                storage.delete(row["storage_path"])
            except StorageError:
                raise HTTPException(503, "Document could not be deleted yet") from None
            repo.delete_document(owner, document_id)
            return Response(status_code=204)
    except AnswerBusy:
        raise HTTPException(503, "Document is busy; please retry") from None


@app.post("/api/v1/documents/{document_id}/question-preview", response_model=QuestionPreview)
def question_preview(document_id: UUID, payload: QuestionPreviewRequest,
                     owner: UUID = Depends(verify_access_token),
                     repo: Repository = Depends(get_repo), models: HostedModels = Depends(get_models),
                     request: Request = None):
    if payload.question_language == "en":
        raise HTTPException(400, "English questions do not need a preview")
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    if row["status"] != "ready":
        raise HTTPException(409, "Document is not ready to answer questions")
    script = script_language(payload.question)
    if not script and payload.question_language not in ("hi", "sa", "mr", "ne") and any(0x0900 <= ord(c) <= 0x097F for c in payload.question):
        script = "hi"
    if script and script != payload.question_language:
        warning = f"This looks like {LANGUAGE_NAMES[script]}, but {LANGUAGE_NAMES[payload.question_language]} is selected. Change the question language or rewrite your question."
        return QuestionPreview(original_question=payload.question.strip(), question_language=payload.question_language,
                               native_script="", english_meaning="", needs_clarification=True,
                               detected_language=script, language_warning=warning)
    cfg = settings()
    if not cfg.supabase_service_role_key:
        raise HTTPException(503, "Question preparation is unavailable")
    event_id = repo.reserve_question_preview(
        owner, document_id, cfg.daily_question_limit, cfg.daily_estimated_usd_limit,
        cfg.question_reserve_usd,
        sample_daily_usd_limit=cfg.guest_sample_daily_usd_limit if row.get("is_sample") else None,
    )
    if not event_id:
        raise HTTPException(429, "Daily question preview or spending limit reached")
    try:
        result, usage = models.prepare_question(payload.question.strip(), payload.question_language)
    except ProviderUncertainCharge:
        repo.settle_question_preview(owner, event_id, 0, 0, cfg.question_reserve_usd, "openai-uncertain")
        raise HTTPException(503, "Question preparation is temporarily unavailable") from None
    except ProviderError:
        repo.settle_question_preview(owner, event_id, 0, 0, 0, "openai-rejected")
        raise HTTPException(503, "Question preparation is temporarily unavailable") from None
    inp, out = _usage_from_provider(usage)
    estimate = _estimate_usd(0, 0, inp, out) if inp or out else cfg.question_reserve_usd
    repo.settle_question_preview(owner, event_id, inp, out, estimate, "gpt-6.1-sol-preview")
    native = result["native_script"].strip()[:1200]
    english = result["english_meaning"].strip()[:1200]
    detected = result.get("detected_language", "uncertain")
    preview_script = script_language(native)
    mismatch = detected != payload.question_language or (preview_script is not None and preview_script != payload.question_language)
    if preview_script and preview_script != payload.question_language:
        detected = preview_script
    warning = None
    if mismatch:
        warning = (f"This looks like {LANGUAGE_NAMES.get(detected, 'another language')}, but {LANGUAGE_NAMES[payload.question_language]} is selected. Change the question language or rewrite your question."
                   if detected != "uncertain" else "BookRAG could not confirm the question language. Please clarify or reword it before asking.")
    unclear = mismatch or result["needs_clarification"] or len(native) < 2 or len(english) < 8
    token = None if unclear else sign_preview(
        cfg.supabase_service_role_key, owner, document_id, str(row.get("sha256") or ""),
        payload.question.strip(), payload.question_language, native, english,
    )
    return QuestionPreview(original_question=payload.question.strip(), question_language=payload.question_language,
                           native_script=native, english_meaning=english,
                           needs_clarification=unclear, detected_language=detected, language_warning=warning,
                           preview_token=token)


@app.post("/api/v1/documents/{document_id}/transcribe-question")
async def transcribe_question(document_id: UUID, file: UploadFile = File(...),
                              question_language: AnswerLanguage = Form(...),
                              owner: UUID = Depends(verify_access_token),
                              repo: Repository = Depends(get_repo),
                              models: HostedModels = Depends(get_models), request: Request = None):
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    if row["status"] != "ready":
        raise HTTPException(409, "Document is not ready to answer questions")
    content_type = (file.content_type or "").split(";")[0].lower()
    suffix = {"audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "mp4"}.get(content_type)
    if not suffix:
        raise HTTPException(400, "Record in WebM, Ogg, or MP4 format")
    audio = await file.read(1_000_001)
    if len(audio) < 100 or len(audio) > 1_000_000:
        raise HTTPException(400, "Recording must be under 1 MB")
    cfg = settings()
    reserve = min(cfg.question_reserve_usd, 0.01)
    event_id = repo.reserve_question_preview(
        owner, document_id, cfg.daily_question_limit, cfg.daily_estimated_usd_limit, reserve,
        sample_daily_usd_limit=cfg.guest_sample_daily_usd_limit if row.get("is_sample") else None,
    )
    if not event_id:
        raise HTTPException(429, "Daily voice or spending limit reached")
    try:
        transcription = models.transcribe(audio, f"question.{suffix}", content_type, question_language)
    except ProviderUncertainCharge:
        repo.settle_question_preview(owner, event_id, 0, 0, reserve, "gpt-transcribe-uncertain")
        raise HTTPException(503, "Voice transcription is temporarily unavailable") from None
    except ProviderError:
        repo.settle_question_preview(owner, event_id, 0, 0, 0, "gpt-transcribe-rejected")
        raise HTTPException(503, "Voice transcription is temporarily unavailable") from None
    # A conservative hold: the provider does not supply a trustworthy duration
    # for every response, and the browser's recording duration is untrusted.
    repo.settle_question_preview(owner, event_id, 0, 0, reserve, "gpt-transcribe-cost-hold")
    transcript = transcription["text"]
    detected_codes = transcription["detected_languages"]
    if len(transcript) < 8 or len(transcript) > 1200:
        raise HTTPException(422, "Could not hear a complete question. Please try again or type it")
    detected = next((code for code in detected_codes if code in LANGUAGE_NAMES and code != question_language), None)
    if detected is None:
        detected = next((code for code in detected_codes if code in LANGUAGE_NAMES), None)
    script = script_language(transcript)
    if not script and question_language not in ("hi", "sa", "mr", "ne") and any(0x0900 <= ord(c) <= 0x097F for c in transcript):
        script = "hi"
    if script and script != question_language:
        detected = script
    mismatch = detected is not None and detected != question_language
    return {"text": transcript, "detected_language": detected, "language_mismatch": mismatch}


@app.post("/api/v1/documents/{document_id}/chat", response_model=Answer)
def chat(document_id: UUID, payload: ChatRequest, owner: UUID = Depends(verify_access_token),
         repo: Repository = Depends(get_repo), models: HostedModels = Depends(get_models), request: Request = None):
    question = payload.question.strip()
    if len(question) < 8:
        raise HTTPException(400, "Question is too short")
    # Ownership and readiness before any saved-answer lookup or hosted call.
    row = _readable_document(repo, owner, document_id, is_guest=_is_guest(request))
    if not row:
        raise HTTPException(404, "Document not found")
    if row["status"] != "ready":
        raise HTTPException(409, "Document is not ready to answer questions")
    search_question = question
    if payload.question_language != "en":
        if not settings().supabase_service_role_key:
            raise HTTPException(503, "Question preparation is unavailable")
        preview = verify_preview(settings().supabase_service_role_key, payload.preview_token or "",
                                 owner, document_id, str(row.get("sha256") or ""),
                                 question, payload.question_language)
        if not preview:
            raise HTTPException(400, "Review and confirm the question translation before asking")
        search_question = preview["english"]
    try:
        # A shared sample uses one lock so identical guest questions cannot
        # launch duplicate paid generations at the same time.
        lock_owner = row["owner_id"] if row.get("is_sample") else owner
        with repo.answer_lock(lock_owner, document_id):
            # A waiting request must recheck ownership and status after deletion.
            answer = _chat_locked(document_id, question, owner, repo, models, payload.answer_language,
                                  is_guest=_is_guest(request), search_question=search_question,
                                  question_language=payload.question_language)
            # Approved demos permit viewing PDF pages and full cited passages.
            if row.get("is_sample") and row["sha256"].lower() not in VIEWABLE_SAMPLE_SHA256:
                return _sample_answer_view(answer, question)
            return answer
    except AnswerBusy:
        raise HTTPException(503, "An answer is still being prepared; please retry") from None


@app.post("/api/v1/chat-multiple", response_model=Answer)
def chat_multiple(payload: MultiChatRequest, owner: UUID = Depends(verify_access_token),
                  repo: Repository = Depends(get_repo), models: HostedModels = Depends(get_models),
                  request: Request = None):
    document_ids = sorted(set(payload.document_ids))
    if len(document_ids) != len(payload.document_ids):
        raise HTTPException(400, "Select each PDF only once")
    rows = [_readable_document(repo, owner, doc_id, is_guest=_is_guest(request)) for doc_id in document_ids]
    if any(row is None for row in rows):
        raise HTTPException(404, "One or more PDFs were not found")
    if any(row["status"] != "ready" for row in rows):
        raise HTTPException(409, "All selected PDFs must be ready")
    # Keep answers involving private PDFs in that user's own saved-answer cache.
    anchor = next((item for item in rows if not item.get("is_sample")), rows[0])
    document_ids = [anchor["id"], *(doc_id for doc_id in document_ids if doc_id != anchor["id"])]
    question = payload.question.strip()
    search_question = question
    if payload.question_language != "en":
        cfg = settings()
        if not cfg.supabase_service_role_key:
            raise HTTPException(503, "Question preparation is unavailable")
        preview_row = next(item for item in rows if item["id"] == payload.document_ids[0])
        preview = verify_preview(cfg.supabase_service_role_key, payload.preview_token or "", owner,
                                 payload.document_ids[0], str(preview_row.get("sha256") or ""),
                                 question, payload.question_language)
        if not preview:
            raise HTTPException(400, "Review and confirm the question translation before asking")
        search_question = preview["english"]
    try:
        lock_owner = anchor["owner_id"] if anchor.get("is_sample") else owner
        with repo.answer_lock(lock_owner, document_ids[0]):
            answer = _chat_locked(document_ids[0], question, owner, repo, models, payload.answer_language,
                                  is_guest=_is_guest(request), search_question=search_question,
                                  question_language=payload.question_language, selected_ids=document_ids)
            return answer
    except AnswerBusy:
        raise HTTPException(503, "An answer is still being prepared; please retry") from None


def _chat_locked(document_id: UUID, question: str, owner: UUID,
                 repo: Repository, models: HostedModels, language: AnswerLanguage = "en",
                 *, is_guest: bool = False, search_question: str | None = None,
                 question_language: AnswerLanguage = "en", selected_ids: list[UUID] | None = None) -> Answer:
    row = _readable_document(repo, owner, document_id, is_guest=is_guest)
    if not row:
        raise HTTPException(404, "Document not found")
    if row["status"] != "ready":
        raise HTTPException(409, "Document is not ready to answer questions")
    selected_rows = None
    if selected_ids is not None:
        selected_rows = [_readable_document(repo, owner, doc_id, is_guest=is_guest) for doc_id in selected_ids]
        if any(item is None for item in selected_rows):
            raise HTTPException(404, "One or more PDFs were not found")
        if any(item["status"] != "ready" for item in selected_rows):
            raise HTTPException(409, "All selected PDFs must be ready")
    document_sha256 = (hashlib.sha256("|".join(f"{item['id']}:{item['sha256']}" for item in selected_rows).encode()).hexdigest()
                       if selected_rows else str(row.get("sha256") or ""))
    search_question = search_question or question
    cache_question = question if question_language == "en" else f"{question}\n{search_question}"
    pipeline_version = answer_pipeline_version(language) + ("" if question_language == "en" else f"+question-{question_language}-v2") + ("+multi-v2" if selected_rows else "")
    lookup_started = time.perf_counter()
    cache_owner = row["owner_id"] if row.get("is_sample") else owner
    saved = repo.find_exact_saved_answer(cache_owner, document_id, canonicalize_question(cache_question),
                                         document_sha256, pipeline_version)
    lookup_ms = round((time.perf_counter() - lookup_started) * 1000)
    cfg = settings()
    reserve_args = (owner, document_id, cfg.daily_question_limit,
                    cfg.daily_estimated_usd_limit, cfg.question_reserve_usd,
                    cfg.questions_per_minute_limit)
    if row.get("is_sample") and not saved:
        usage_event = repo.reserve_question(
            *reserve_args, sample_daily_usd_limit=cfg.guest_sample_daily_usd_limit
        )
    else:
        usage_event = repo.reserve_question(*reserve_args)
    if not usage_event:
        raise HTTPException(429, "Daily question or estimated usage limit reached")
    if saved:
        # Exact hit: no Voyage or OpenAI call. Release the $0.05 hold.
        repo.settle_reused_question(owner, usage_event)
        return _answer_from_saved(saved, reused=True, search_ms=lookup_ms, language=language)
    embed_tokens = 0
    rerank_tokens = 0
    try:
        start = time.perf_counter()
        vectors, embed_tokens = models.embed([search_question], "query")
        query_vector = vectors[0]
        passage_owner = row["owner_id"] if row.get("is_sample") else owner
        if selected_rows:
            # A large PDF must not crowd a smaller selected PDF out of the
            # search pool before the reranker sees its passages.
            per_source_limit = max(4, 20 // len(selected_rows))
            pool = []
            for item in selected_rows:
                source_owner = item["owner_id"] if item.get("is_sample") else owner
                source_dense = [dict(p, document_id=item["id"], document_title=item["title"])
                                for p in repo.dense_top(source_owner, item["id"], query_vector, 30)]
                source_lexical = [dict(p, document_id=item["id"], document_title=item["title"])
                                  for p in bm25_top(repo.passages(source_owner, item["id"]), search_question, 30)]
                pool.extend(fuse(source_dense, source_lexical, per_source_limit))
        else:
            dense = repo.dense_top(passage_owner, document_id, query_vector, 30)
            lexical = bm25_top(repo.passages(passage_owner, document_id), search_question, 30)
            pool = fuse(dense, lexical, 20)
        search_ms = round((time.perf_counter() - start) * 1000)
        start = time.perf_counter()
        reranked, rerank_tokens = models.rerank(search_question, pool)
        top_five = (cover_selected_sources(reranked, selected_ids) if selected_rows else reranked[:5])
        rerank_ms = round((time.perf_counter() - start) * 1000)
        start = time.perf_counter()
        # Preserve the established English provider call, including test and
        # verification wrappers that implement its original two-arg interface.
        answer_question = question if question_language == "en" else (
            f"Original question ({question_language}): {question}\nConfirmed English meaning: {search_question}"
        )
        raw, usage = (models.answer(answer_question, top_five) if language == "en"
                      else models.answer(answer_question, top_five, language))
        answer_ms = round((time.perf_counter() - start) * 1000)
    except ProviderUncertainCharge:
        # The provider may have billed the in-flight call. Keep at least the hold.
        known = _estimate_usd(embed_tokens, rerank_tokens, 0, 0)
        repo.settle_question(
            owner, usage_event, embed_tokens + rerank_tokens, 0,
            max(known, cfg.question_reserve_usd),
            provider="uncertain",
        )
        raise HTTPException(503, "Answer service is temporarily unavailable") from None
    except ProviderError:
        known = _estimate_usd(embed_tokens, rerank_tokens, 0, 0)
        repo.settle_question(
            owner, usage_event, embed_tokens + rerank_tokens, 0, known,
            provider="rejected",
        )
        raise HTTPException(503, "Answer service is temporarily unavailable") from None
    sent = {str(p["id"]): p for p in top_five}
    match = raw.get("event_match")
    enough = bool(raw.get("enough_evidence")) and match == "direct_answer"
    unverified_citation = False
    cited = raw.get("supporting_passage_ids") or []
    citations = []
    if enough:
        for passage_id in dict.fromkeys(cited):
            if passage_id not in sent:
                # Never present a model-generated ID or page as evidence.
                enough = False
                unverified_citation = True
                citations = []
                break
            p = sent[passage_id]
            # Full source chunk (at most 450 tokens), so a supporting line at its end is visible.
            citations.append(Citation(passage_id=p["id"], pdf_page=p["pdf_page"], excerpt=p["text"],
                                      document_id=p.get("document_id")))
        if not citations:
            enough = False
            unverified_citation = True
    if not enough:
        citations = []
    answer_text = raw["answer"] if enough else REFUSALS[language]
    evidence_status = "unverified" if unverified_citation else match
    citation_payload = [c.model_dump(mode="json") for c in citations]
    signature = question_signature(cache_question)
    if selected_rows:
        signature["document_ids"] = [str(item["id"]) for item in selected_rows]
    answer_in, answer_out = _usage_from_provider(usage if isinstance(usage, dict) else {})
    estimate = _estimate_usd(embed_tokens, rerank_tokens, answer_in, answer_out)
    repo.settle_question(
        owner, usage_event, embed_tokens + rerank_tokens + answer_in, answer_out, estimate,
        provider="voyage-4-large+rerank-3+gpt-6.1-sol",
    )
    reported = Usage(input_tokens=answer_in, output_tokens=answer_out, estimated_usd=estimate)
    try:
        stored = repo.save_answer(
            cache_owner, document_id, question, signature["canonical"], signature,
            answer_text, enough, evidence_status, citation_payload, document_sha256, pipeline_version,
        )
    except DatabaseError as exc:
        # An optional cache write must not discard an answer already paid for.
        logger.warning("Saved-answer cache write failed: %s", type(exc).__name__)
        stored = None
    if stored:
        return _answer_from_saved(
            stored, reused=False, search_ms=search_ms, rerank_ms=rerank_ms, answer_ms=answer_ms,
            usage=reported, language=language,
        )
    return Answer(answer=answer_text, enough_evidence=enough, evidence_status=evidence_status,
                  citations=citations, timings_ms=Timings(search=search_ms, rerank=rerank_ms, answer=answer_ms),
                  usage=reported,
                  reused_answer=False, answer_language=language)
