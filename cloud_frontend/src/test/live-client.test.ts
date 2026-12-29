import { beforeEach, describe, expect, it, vi } from "vitest";
import { createLiveClient } from "@/lib/api/client";

describe("live API client", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const headers = new Headers(init?.headers);
        if (!headers.get("Authorization")?.startsWith("Bearer ")) {
          return new Response(JSON.stringify({ error: { code: "unauthenticated", message: "Sign in" } }), {
            status: 401,
          });
        }
        if (url.endsWith("/api/v1/me")) {
          return Response.json({
            user_id: "user-1",
            daily_questions_used: 2,
            daily_uploads_used: 1,
          });
        }
        if (url.endsWith("/api/v1/documents/doc-1/chat") && init?.method === "POST") {
          return Response.json({
            answer: "Respuesta en español.", answer_language: "es",
            enough_evidence: true, evidence_status: "direct_answer", citations: [],
            timings_ms: { search: 1, rerank: 1, answer: 1 },
            usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0.001 },
          });
        }
        if (url.endsWith("/api/v1/chat-multiple") && init?.method === "POST") {
          return Response.json({
            answer: "Both PDFs support this answer.", enough_evidence: true,
            evidence_status: "direct_answer", answer_language: "en",
            citations: [{ passage_id: "passage-2", document_id: "doc-2", pdf_page: 7, excerpt: "Evidence" }],
            timings_ms: { search: 1, rerank: 1, answer: 1 },
            usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0.001 },
          });
        }
        if (url.endsWith("/api/v1/documents/doc-1/question-preview") && init?.method === "POST") {
          return Response.json({ original_question: "njan poyittu varam", question_language: "ml",
            native_script: "ഞാൻ പോയിട്ട് വരാം", english_meaning: "I will go and come back",
            needs_clarification: false, preview_token: "signed-preview" });
        }
        if (url.endsWith("/api/v1/documents/doc-1/pdf")) {
          return new Response(new Uint8Array([37, 80, 68, 70, 45]), {
            headers: { "content-type": "application/pdf" },
          });
        }
        if (url.includes("/api/v1/documents/doc-1") && init?.method === "DELETE") {
          return new Response(null, { status: 204 });
        }
        if (url.includes("/api/v1/documents/gone") && init?.method === "DELETE") {
          return new Response(null, { status: 404 });
        }
        if (url.endsWith("/api/v1/documents") && init?.method === "POST") {
          return new Response(
            JSON.stringify({
              document: {
                id: "doc-1",
                title: "Paper",
                filename: "paper.pdf",
                status: "queued",
                page_count: 0,
                passage_count: 0,
                error: null,
                created_at: "2026-10-24T00:00:00Z",
                updated_at: "2026-10-24T00:00:00Z",
              },
            }),
            { status: 202 },
          );
        }
        return new Response("missing", { status: 404 });
      }),
    );
  });

  it("sends the Bearer token and never a user id", async () => {
    const client = createLiveClient(async () => "test-token");
    const me = await client.me();
    expect(me.user_id).toBe("user-1");
    const call = vi.mocked(fetch).mock.calls[0];
    const headers = new Headers(call[1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(JSON.stringify(call[1])).not.toMatch(/user_id/);
  });

  it("sends the selected answer language with the question", async () => {
    const client = createLiveClient(async () => "test-token");
    const answer = await client.chat("doc-1", "What happened in this PDF?", "es");
    expect(answer.answer_language).toBe("es");
    const call = vi.mocked(fetch).mock.calls[0];
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      question: "What happened in this PDF?", answer_language: "es",
    });
  });

  it("sends selected PDFs and preserves the PDF for each citation", async () => {
    const client = createLiveClient(async () => "test-token");
    const answer = await client.chatMultiple(["doc-1", "doc-2"], "What do both PDFs say?");
    expect(answer.citations[0].document_id).toBe("doc-2");
    const call = vi.mocked(fetch).mock.calls[0];
    expect(String(call[0])).toContain("/api/v1/chat-multiple");
    expect(JSON.parse(String(call[1]?.body))).toEqual({
      document_ids: ["doc-1", "doc-2"], question: "What do both PDFs say?", answer_language: "en",
    });
  });

  it("previews a selected question language and sends its confirmation token", async () => {
    const client = createLiveClient(async () => "test-token");
    const preview = await client.prepareQuestion("doc-1", "njan poyittu varam", "ml");
    expect(preview.native_script).toBe("ഞാൻ പോയിട്ട് വരാം");
    expect(preview.english_meaning).toBe("I will go and come back");
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[0][1]?.body))).toEqual({
      question: "njan poyittu varam", question_language: "ml",
    });
    await client.chat("doc-1", "njan poyittu varam", "en", "ml", preview.preview_token);
    expect(JSON.parse(String(vi.mocked(fetch).mock.calls[1][1]?.body))).toEqual({
      question: "njan poyittu varam", answer_language: "en",
      question_language: "ml", preview_token: "signed-preview",
    });
  });

  it("treats 202 upload as success", async () => {
    const client = createLiveClient(async () => "test-token");
    const file = new File([new Uint8Array([1, 2, 3])], "paper.pdf", { type: "application/pdf" });
    const doc = await client.uploadDocument(file);
    expect(doc.status).toBe("queued");
    expect(doc.id).toBe("doc-1");
  });

  it("identifies an existing PDF returned by the upload endpoint", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      document: {
        id: "doc-existing", title: "Paper", filename: "paper.pdf", status: "ready",
        page_count: 2, passage_count: 4, error: null,
        created_at: "2026-10-24T00:00:00Z", updated_at: "2026-10-24T00:00:00Z",
      },
      already_exists: true,
    })));
    const client = createLiveClient(async () => "test-token");
    const file = new File([new Uint8Array([1, 2, 3])], "paper.pdf", { type: "application/pdf" });
    const doc = await client.uploadDocument(file);
    expect(doc.id).toBe("doc-existing");
    expect(doc.already_exists).toBe(true);
  });

  it("downloads a private PDF with the bearer token and no browser cache", async () => {
    const client = createLiveClient(async () => "test-token");
    expect(new TextDecoder().decode(await client.getPdf("doc-1"))).toBe("%PDF-");
    const call = vi.mocked(fetch).mock.calls[0];
    expect(new Headers(call[1]?.headers).get("Authorization")).toBe("Bearer test-token");
    expect(call[1]?.cache).toBe("no-store");
  });

  it("treats DELETE 204 as success", async () => {
    const client = createLiveClient(async () => "test-token");
    await expect(client.deleteDocument("doc-1")).resolves.toBeUndefined();
  });

  it("treats DELETE 404 as already gone", async () => {
    const client = createLiveClient(async () => "test-token");
    await expect(client.deleteDocument("gone")).resolves.toBeUndefined();
  });

  it("refuses to send a mock.local token to the live API", async () => {
    const client = createLiveClient(async () => "mock.local.not-a-session");
    await expect(client.me()).rejects.toMatchObject({ httpStatus: 401, code: "unauthenticated" });
    expect(vi.mocked(fetch)).not.toHaveBeenCalled();
  });
});
