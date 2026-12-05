import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/** Render the model's plain Markdown as readable content without allowing raw HTML. */
export function AnswerContent({ text }: { text: string }) {
  const cleaned = text.replace(/^\s*#{1,6}\s*$/gm, "").replace(/\s*—\s*/g, ", ").trim();
  return <div className="answer-content"><ReactMarkdown remarkPlugins={[remarkGfm]} components={{
    table: ({ children }) => <div className="answer-table-scroll"><table>{children}</table></div>,
  }}>{cleaned}</ReactMarkdown></div>;
}
