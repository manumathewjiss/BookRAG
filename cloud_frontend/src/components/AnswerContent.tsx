import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Render the model's plain Markdown as readable content without allowing raw HTML. */
export function AnswerContent({ text }: { text: string }) {
  const cleaned = text.replace(/^\s*#{1,6}\s*$/gm, "").trim();
  return <div className="answer-content"><ReactMarkdown remarkPlugins={[remarkGfm]}>{cleaned}</ReactMarkdown></div>;
}
