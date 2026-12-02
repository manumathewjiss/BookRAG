import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { CitationPanel } from "@/components/CitationPanel";
import { EmptyState } from "@/components/EmptyState";
import { EvidenceBadge, StatusBadge } from "@/components/StatusBadge";
import type { Answer } from "@/lib/api/types";

const grounded: Answer = {
  answer: "A high-level language is easy for humans to read.",
  enough_evidence: true,
  evidence_status: "direct_answer",
  citations: [
    {
      passage_id: "p1",
      pdf_page: 23,
      excerpt: "A high-level language is a programming language like Python.",
    },
  ],
  timings_ms: { search: 1, rerank: 1, answer: 1 },
  usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0 },
};

const refusal: Answer = {
  answer: "The uploaded PDF does not confirm that.",
  enough_evidence: false,
  evidence_status: "absent",
  citations: [],
  timings_ms: { search: 1, rerank: 1, answer: 1 },
  usage: { input_tokens: 1, output_tokens: 1, estimated_usd: 0 },
};

describe("UI pieces", () => {
  it("shows empty-library copy", () => {
    render(<EmptyState title="No PDFs yet">Drop a PDF to get started.</EmptyState>);
    expect(screen.getByText("No PDFs yet")).toBeInTheDocument();
  });

  it("labels document status", () => {
    render(<StatusBadge status="processing" />);
    expect(screen.getByText("Indexing")).toBeInTheDocument();
  });

  it("renders clickable citations with filename, page, and excerpt", async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    render(
      <CitationPanel
        answer={grounded}
        question="What is a high-level language?"
        filename="thinkpython.pdf"
        selected={null}
        onSelect={onSelect}
      />,
    );
    expect(screen.getByText(/thinkpython\.pdf · p\. 23/)).toBeInTheDocument();
    expect(screen.getByText(/high-level language/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /thinkpython\.pdf/i }));
    expect(onSelect).toHaveBeenCalledWith(grounded.citations[0]);
  });

  it("shows shared-sample evidence without a page-opening control or full passage", () => {
    render(
      <CitationPanel answer={grounded} question="What is a high-level language?"
        filename="sample.pdf" sampleMode selected={null} onSelect={() => undefined} />,
    );
    expect(screen.getByText(/sample\.pdf · p\. 23/)).toBeInTheDocument();
    expect(screen.getByText(/programming language like Python/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /sample\.pdf/i })).not.toBeInTheDocument();
    expect(screen.queryByText("Show full passage")).not.toBeInTheDocument();
  });

  it("shows the rest of a long passage and removes the expand button", async () => {
    const user = userEvent.setup();
    const longAnswer = { ...grounded, citations: [{ ...grounded.citations[0], excerpt: `A high-level language is easy to read. ${"Further explanation from this PDF. ".repeat(55)}` }] };
    const { container } = render(<CitationPanel answer={longAnswer} question="What is a high-level language?" filename="thinkpython.pdf" selected={null} onSelect={() => undefined} />);
    await user.click(screen.getByRole("button", { name: "Show full passage" }));
    expect(screen.queryByRole("button", { name: "Show full passage" })).not.toBeInTheDocument();
    expect(container.querySelector(".full-passage p")?.textContent).toBe(longAnswer.citations[0].excerpt);
  });

  it("loads full evidence for an older shortened citation", async () => {
    const user = userEvent.setup();
    const shortAnswer = { ...grounded, citations: [{ ...grounded.citations[0], excerpt: "A high-level language is easy…" }] };
    const full = "A high-level language is easy to read. The remaining explanation is on this PDF page.";
    const onExpand = vi.fn().mockResolvedValue({ text: full, source: "passage" });
    render(<CitationPanel answer={shortAnswer} question="What is a high-level language?" filename="thinkpython.pdf" selected={null} onSelect={() => undefined} onExpand={onExpand} />);
    await user.click(screen.getByRole("button", { name: "Show full passage" }));
    expect(await screen.findByText(full)).toBeInTheDocument();
    expect(onExpand).toHaveBeenCalledWith(shortAnswer.citations[0]);
    expect(screen.queryByRole("button", { name: "Show full passage" })).not.toBeInTheDocument();
  });

  it("labels unverified Sol answers as withheld", () => {
    render(<EvidenceBadge enough={false} status="unverified" />);
    expect(screen.getByText(/Answer withheld/)).toBeInTheDocument();
  });

  it("does not offer citations when evidence is unverified", () => {
    const unverified: Answer = {
      ...grounded,
      enough_evidence: true,
      evidence_status: "unverified",
      citations: [],
      answer: "This claimed answer must not be treated as cited support.",
    };
    render(
      <CitationPanel answer={unverified} question="What is a high-level language?" filename="thinkpython.pdf" selected={null} onSelect={() => undefined} />,
    );
    expect(screen.getByText(/Answer withheld/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /thinkpython\.pdf/i })).not.toBeInTheDocument();
  });

  it("shows refusal copy when evidence is absent", () => {
    render(
      <CitationPanel answer={refusal} question="What is a high-level language?" filename="thinkpython.pdf" selected={null} onSelect={() => undefined} />,
    );
    expect(screen.getByText("Not in this PDF")).toBeInTheDocument();
    expect(screen.getByText(/No cited passage was returned/)).toBeInTheDocument();
  });
});
