import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import type { Document } from "@/lib/api/types";

const docs: Document[] = ["project", "resume"].map((id) => ({
  id, title: id === "project" ? "Project Documentations" : "Manu Mathew Jiss Resume",
  filename: `${id}.pdf`, status: "ready", page_count: 1, passage_count: 1,
  error: null, created_at: "", updated_at: "",
}));
const chat = vi.fn(async () => ({
  answer: "The resume names Manu Mathew Jiss.", enough_evidence: true,
  evidence_status: "direct_answer" as const,
  citations: [{ passage_id: "passage", pdf_page: 1, excerpt: "Manu Mathew Jiss", document_id: null }],
  timings_ms: { search: 1, rerank: 1, answer: 1 },
  usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0 },
}));

vi.mock("@/lib/api", () => ({ getClient: () => ({
  listDocuments: async () => docs, getDocument: async (id: string) => docs.find((doc) => doc.id === id),
  chat,
}) }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({
  session: { user: { id: "multi-test-user" } }, getAccessToken: async () => "test-token",
}) }));
vi.mock("@/lib/auth/useApiGuard", () => ({ useApiGuard: () => async (error: Error) => error.message }));

import { ChatWorkspace } from "@/components/ChatWorkspace";

beforeEach(() => { localStorage.clear(); chat.mockClear(); window.history.replaceState({}, "", "/chat/project"); });

it("opens the Ask page with the PDF set chosen in Library", async () => {
  window.history.replaceState({}, "", "/chat/resume?pdfs=resume%2Cproject");
  render(<ChatWorkspace documentId="resume" />);
  expect(await screen.findByRole("checkbox", { name: "Project Documentations" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Manu Mathew Jiss Resume" })).toBeChecked();
  expect(screen.getByText("2 PDFs selected")).toBeInTheDocument();
});

it("lets a reader exclude the opened PDF and cites the one selected PDF", async () => {
  const user = userEvent.setup();
  render(<ChatWorkspace documentId="project" />);
  const resume = await screen.findByRole("checkbox", { name: "Manu Mathew Jiss Resume" });
  await user.click(resume);
  await user.click(screen.getByRole("checkbox", { name: "Project Documentations" }));
  expect(screen.getByRole("checkbox", { name: "Project Documentations" })).not.toBeChecked();
  expect(screen.getByText("1 PDF selected")).toBeInTheDocument();

  await user.type(screen.getByRole("textbox", { name: "Question" }), "Who is named in the resume?");
  await user.click(screen.getByRole("button", { name: "Ask" }));
  await waitFor(() => expect(chat).toHaveBeenCalledWith("resume", "Who is named in the resume?", "en", "en", null));
  await waitFor(() => {
    const stored = JSON.parse(localStorage.getItem("bookrag.chat.multi-test-user.project") || "[]");
    expect(stored[0].answer.citations[0].document_id).toBe("resume");
  });
});
