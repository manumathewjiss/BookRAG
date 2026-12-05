import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AnswerContent } from "@/components/AnswerContent";

describe("answer presentation", () => {
  it("renders model headings, lists and comparison tables without raw markers", () => {
    const { container } = render(<AnswerContent text={"### Comparison\n\n| Aspect | Acupuncture | Dry needling |\n| --- | --- | --- |\n| Basis | Traditional medicine | Anatomy |\n\n1. First point\n2. Second point"} />);
    expect(screen.getByRole("heading", { name: "Comparison" })).toBeInTheDocument();
    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "Anatomy" })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(container.textContent).not.toContain("###");
    expect(container.textContent).not.toContain("| ---");
  });

  it("replaces long dashes in displayed answers", () => {
    const { container } = render(<AnswerContent text="The points targeted—not the needles used." />);
    expect(container).toHaveTextContent("The points targeted, not the needles used.");
    expect(container.textContent).not.toContain("—");
  });
});
