import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import type { Document } from "@/lib/api/types";

const docs: Document[] = ["project", "resume"].map((id) => ({
  id, title: id === "project" ? "Project Documentations" : "Resume",
  filename: `${id}.pdf`, status: "ready", page_count: 1, passage_count: 1,
  error: null, created_at: "", updated_at: "",
}));
const getAccessToken = async () => "test-token";
const client = {
  mode: "live", listDocuments: async () => docs,
  me: async () => ({ user_id: "test-user", daily_uploads_used: 0, daily_questions_used: 0 }),
};
vi.mock("@/lib/api", () => ({ getClient: () => client }));
vi.mock("@/lib/auth/AuthProvider", () => ({ useAuth: () => ({
  session: { user: { id: "test-user" } }, getAccessToken,
}) }));
vi.mock("@/lib/auth/useApiGuard", () => ({ useApiGuard: () => async (error: Error) => error.message }));

import { DocumentLibrary } from "@/components/DocumentLibrary";

it("passes the selected PDFs from Library to the Ask page", async () => {
  const user = userEvent.setup();
  render(<DocumentLibrary />);
  expect(screen.queryByRole("button", { name: "Select a book" })).not.toBeInTheDocument();
  const resume = await screen.findByRole("checkbox", { name: "Resume" });
  await user.click(resume);
  const group = screen.getByRole("region", { name: "Choose PDFs for a question" });
  const askSelected = within(group).getByRole("link", { name: /Ask 2 PDFs/ });
  expect(askSelected).toHaveAttribute("href", "/chat/project?pdfs=project%2Cresume");
  expect(screen.getAllByRole("link", { name: /Ask \d PDFs?/ })).toHaveLength(1);
  await user.click(screen.getByRole("checkbox", { name: "Project Documentations" }));
  expect(within(group).getByRole("link", { name: /Ask 1 PDF/ })).toHaveAttribute("href", "/chat/resume?pdfs=resume");
  expect(within(group).getByRole("button", { name: "Remove Resume" })).toBeInTheDocument();
});
