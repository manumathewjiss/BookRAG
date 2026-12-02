import type { ChatTurn } from "@/lib/chat/history";
import { displayAnswerText } from "@/lib/chat/display";
import { isWithheldAnswer } from "@/lib/api/types";

export function buildAnswersText(title: string, turns: ChatTurn[]): string {
  const sections = turns.filter((turn) => turn.answer).map((turn, index) => {
    const answer = turn.answer!;
    const pages = [...new Set(answer.citations.map((citation) => citation.pdf_page))];
    const response = isWithheldAnswer(answer)
      ? "This answer was withheld because its citations could not be verified."
      : displayAnswerText(answer.answer);
    return `${index + 1}. Question: ${turn.question}\n\nAnswer: ${response}${pages.length ? `\n\nCited PDF pages: ${pages.join(", ")}` : ""}`;
  });
  return `PagesQ | ${title}\n\n${sections.join("\n\n---\n\n")}\n`;
}
