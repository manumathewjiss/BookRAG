import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { saveHistory, type ChatTurn } from "@/lib/chat/history";

const push = vi.fn();
const doc = { id: "book", title: "Book", filename: "book.pdf", status: "ready",
  page_count: 1, passage_count: 1, error: null, created_at: "", updated_at: "" };
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/api", () => {
  const client = { getDocument: async () => doc };
  return { getClient: () => client };
});
vi.mock("@/lib/auth/AuthProvider", () => {
  const auth = { session: { user: { id: "evidence-test-user" } }, getAccessToken: async () => "test-token" };
  return { useAuth: () => auth };
});
vi.mock("@/lib/auth/useApiGuard", () => {
  const guard = async (error: Error) => error.message;
  return { useApiGuard: () => guard };
});
vi.mock("@/components/PdfViewer", () => ({ PdfViewer: ({ page }: { page: number }) => <div>PDF page {page}</div> }));

import { AnswerEvidence } from "@/components/AnswerEvidence";

const turns: ChatTurn[] = [
  { id: "first", question: "What is the first topic?", createdAt: "2026-12-29T10:00:00Z", status: "ok",
    answer: { answer: "The first answer.", citations: [{ passage_id: "first-passage", pdf_page: 1, excerpt: "First source passage" }], enough_evidence: true, evidence_status: "direct_answer",
      timings_ms: { search: 0, rerank: 0, answer: 0 }, usage: { input_tokens: 0, output_tokens: 0, estimated_usd: 0 } } },
  { id: "second", question: "What is the second topic?", createdAt: "2026-12-29T10:01:00Z", status: "ok",
    answer: { answer: "The second answer.", citations: [{ passage_id: "second-passage", pdf_page: 2, excerpt: "Second source passage" }], enough_evidence: true, evidence_status: "direct_answer",
      timings_ms: { search: 0, rerank: 0, answer: 0 }, usage: { input_tokens: 0, output_tokens: 0, estimated_usd: 0 } } },
];

beforeEach(() => {
  localStorage.clear();
  push.mockClear();
  saveHistory("evidence-test-user", "book", turns);
});

it("switches the displayed answer and evidence through the question dropdown", async () => {
  const user = userEvent.setup();
  const view = render(<AnswerEvidence documentId="book" turnId="first" />);
  expect(await screen.findByRole("heading", { name: "What is the first topic?" })).toBeInTheDocument();
  expect(screen.getByText("PDF page 1")).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Choose a question" }));
  await user.click(screen.getByRole("option", { name: /What is the second topic.*The second answer/ }));
  expect(push).toHaveBeenCalledWith("/chat/book/evidence/second");
  view.rerender(<AnswerEvidence documentId="book" turnId="second" />);
  await waitFor(() => expect(screen.getByRole("heading", { name: "What is the second topic?" })).toBeInTheDocument());
  expect(screen.getByText("The second answer.")).toBeInTheDocument();
  expect(screen.getByText("PDF page 2")).toBeInTheDocument();
  expect(screen.getByText("Second source passage")).toBeInTheDocument();
});
