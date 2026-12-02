import { describe, expect, it } from "vitest";
import { buildAnswersText } from "@/lib/chat/export";
import type { ChatTurn } from "@/lib/chat/history";

describe("answer download", () => {
  it("includes selected question, answer, and cited page without pipeline details", () => {
    const turn: ChatTurn = {
      id: "one", question: "What is this chapter about?", createdAt: "2026-12-02", status: "ok",
      answer: {
        answer: "It describes **integrated medicine**.", enough_evidence: true,
        evidence_status: "direct_answer", citations: [{ passage_id: "p1", pdf_page: 12, excerpt: "Integrated medicine" }],
        timings_ms: { search: 1, rerank: 1, answer: 1 }, usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0 },
      },
    };
    expect(buildAnswersText("Course PDF", [turn])).toContain("Question: What is this chapter about?");
    expect(buildAnswersText("Course PDF", [turn])).toContain("Answer: It describes integrated medicine.");
    expect(buildAnswersText("Course PDF", [turn])).toContain("Cited PDF pages: 12");
  });
});
