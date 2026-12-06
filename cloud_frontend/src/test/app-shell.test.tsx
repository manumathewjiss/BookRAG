import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

const replace = vi.fn();
const signOut = vi.fn(async () => undefined);
let pathname = "/library";
let anonymous = false;

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, push: vi.fn() }),
  usePathname: () => pathname,
}));

vi.mock("@/lib/auth/AuthProvider", () => ({
  useAuth: () => ({
    session: { user: { id: "user-1", email: anonymous ? "" : "reader@bookrag.local", isAnonymous: anonymous }, accessToken: "tok", source: "supabase" },
    loading: false,
    signOut,
  }),
}));

import { AppShell } from "@/components/AppShell";
import { saveHistory } from "@/lib/chat/history";

function sideNavigation() {
  return within(document.querySelector(".side-nav") as HTMLElement);
}

describe("AppShell", () => {
  it("returns from Library to the last Ask page", () => {
    const documentId = "fedb7c1a-3ee9-4c58-9cfb-4875af378569";
    pathname = `/chat/${documentId}`;
    const view = render(<AppShell><p>Chat body</p></AppShell>);
    pathname = "/library";
    view.rerender(<AppShell><p>Library body</p></AppShell>);
    expect(sideNavigation().getByRole("link", { name: "Ask" })).toHaveAttribute("href", `/chat/${documentId}`);
    view.unmount();
    sessionStorage.clear();
    pathname = "/library";
  });

  it("forgets an Ask page when its PDF is no longer in the library", () => {
    const documentId = "fedb7c1a-3ee9-4c58-9cfb-4875af378569";
    sessionStorage.setItem("bookrag-last-chat:user-1", documentId);
    pathname = "/library";
    render(<AppShell><p>Library body</p></AppShell>);
    expect(sideNavigation().getByRole("link", { name: "Ask" })).toHaveAttribute("href", `/chat/${documentId}`);
    act(() => {
      window.dispatchEvent(new CustomEvent("bookrag-documents-loaded", {
        detail: { userId: "user-1", documentIds: [] },
      }));
    });
    expect(sideNavigation().getByRole("link", { name: "Ask" })).toHaveAttribute("href", "/library#books");
    expect(sessionStorage.getItem("bookrag-last-chat:user-1")).toBeNull();
  });

  it("shows Evidence as an in-app section for a saved answer", () => {
    const documentId = "fedb7c1a-3ee9-4c58-9cfb-4875af378569";
    saveHistory("user-1", documentId, [{
      id: "answer-1", question: "What is this book about?", createdAt: "2026-11-30T00:00:00Z", status: "ok",
      answer: { answer: "A book about learning.", enough_evidence: true, evidence_status: "direct_answer",
        citations: [{ passage_id: "p1", pdf_page: 1, excerpt: "Learning" }],
        timings_ms: { search: 0, rerank: 0, answer: 0 }, usage: { input_tokens: 0, output_tokens: 0, estimated_usd: 0 } },
    }]);
    pathname = `/chat/${documentId}`;
    const view = render(<AppShell><p>Ask page</p></AppShell>);
    const evidence = sideNavigation().getByRole("link", { name: "Evidence" });
    expect(evidence).toHaveAttribute("href", `/chat/${documentId}/evidence/answer-1`);
    pathname = `/chat/${documentId}/evidence/answer-1`;
    view.rerender(<AppShell><p>Evidence page</p></AppShell>);
    expect(sideNavigation().getByRole("link", { name: "Evidence" })).toHaveAttribute("aria-current", "page");
    view.unmount();
    localStorage.clear();
    sessionStorage.clear();
    pathname = "/library";
  });

  it("keeps Evidence tied to the selected PDF when another PDF has answers", () => {
    const gitaId = "f30fe6f8-ee85-44d8-b50f-f9c842d78c9f";
    const amId = "fedb7c1a-3ee9-4c58-9cfb-4875af378569";
    saveHistory("user-1", gitaId, [{
      id: "gita-answer", question: "What is the Gita about?", createdAt: "2026-12-05T00:00:00Z", status: "ok",
      answer: { answer: "A teaching.", enough_evidence: true, evidence_status: "direct_answer", citations: [],
        timings_ms: { search: 0, rerank: 0, answer: 0 }, usage: { input_tokens: 0, output_tokens: 0, estimated_usd: 0 } },
    }]);
    pathname = `/chat/${gitaId}`;
    const view = render(<AppShell><p>Gita</p></AppShell>);
    expect(sideNavigation().getByRole("link", { name: "Evidence" })).toHaveAttribute("href", `/chat/${gitaId}/evidence/gita-answer`);
    pathname = `/chat/${amId}`;
    view.rerender(<AppShell><p>AM book</p></AppShell>);
    expect(sideNavigation().queryByRole("link", { name: "Evidence" })).not.toBeInTheDocument();
    act(() => window.dispatchEvent(new CustomEvent("bookrag-evidence-ready", {
      detail: { userId: "user-1", documentId: gitaId, turnId: "gita-answer" },
    })));
    expect(sideNavigation().queryByRole("link", { name: "Evidence" })).not.toBeInTheDocument();
    pathname = "/library";
    view.rerender(<AppShell><p>Library</p></AppShell>);
    act(() => window.dispatchEvent(new CustomEvent("bookrag-selected-document", {
      detail: { userId: "user-1", documentId: gitaId },
    })));
    expect(sideNavigation().getByRole("link", { name: "Evidence" })).toHaveAttribute("href", `/chat/${gitaId}/evidence/gita-answer`);
    act(() => window.dispatchEvent(new CustomEvent("bookrag-selected-document", {
      detail: { userId: "user-1", documentId: amId },
    })));
    expect(sideNavigation().queryByRole("link", { name: "Evidence" })).not.toBeInTheDocument();
    view.unmount();
    localStorage.clear();
    sessionStorage.clear();
    pathname = "/library";
  });

  it("logs out and returns to sign-in", async () => {
    const user = userEvent.setup();
    render(
      <AppShell>
        <p>Library body</p>
      </AppShell>,
    );
    expect(screen.getByText("reader@bookrag.local")).toBeInTheDocument();
    expect(sideNavigation().getByRole("link", { name: "Ask" })).toHaveAttribute("href", "/library#books");
    await user.click(screen.getByRole("button", { name: /log out/i }));
    expect(signOut).toHaveBeenCalled();
    expect(replace).toHaveBeenCalledWith("/login");
  });

  it("warns a guest before losing access to the library", async () => {
    anonymous = true;
    signOut.mockClear();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    const user = userEvent.setup();
    render(<AppShell><p>Guest content</p></AppShell>);
    expect(screen.getByText("Guest library")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /log out/i }));
    expect(confirm).toHaveBeenCalled();
    expect(signOut).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await user.click(screen.getByRole("button", { name: /log out/i }));
    expect(signOut).toHaveBeenCalledTimes(1);
    confirm.mockRestore();
    anonymous = false;
  });
});
