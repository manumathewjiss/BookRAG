"use client";

import { useEffect, useRef, useState } from "react";
import type { BookragClient } from "@/lib/api";
import { errorMessage } from "@/lib/api";

export function PdfViewer({
  documentId,
  filename,
  page,
  client,
  large = false,
}: {
  documentId: string;
  filename: string;
  page: number;
  client: BookragClient;
  large?: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<Promise<import("pdfjs-dist").PDFDocumentProxy> | null>(null);
  const [message, setMessage] = useState("Loading page…");
  const [pageCount, setPageCount] = useState<number | null>(null);
  const [renderedPage, setRenderedPage] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let renderTask: ReturnType<import("pdfjs-dist").PDFPageProxy["render"]> | null = null;
    async function render() {
      setMessage("Opening PDF…");
      if (!pdfRef.current) {
        pdfRef.current = (async () => {
          const data = await client.getPdf(documentId);
          const pdfjs = await import("pdfjs-dist");
          // Served from public/; next.config copies pdfjs-dist's worker so Next does not bundle it.
          pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
          return pdfjs.getDocument({ data: new Uint8Array(data).slice() }).promise;
        })().catch((err) => { pdfRef.current = null; throw err; });
      }
      const pdf = await pdfRef.current;
      if (cancelled) return;
      setPageCount(pdf.numPages);
      const target = Math.min(Math.max(1, page), pdf.numPages);
      const pdfPage = await pdf.getPage(target);
      const narrow = typeof window !== "undefined" && window.innerWidth < 720;
      const naturalWidth = pdfPage.getViewport({ scale: 1 }).width;
      const availableWidth = frameRef.current?.clientWidth || naturalWidth;
      const scale = large ? Math.min(1.8, Math.max(0.6, (availableWidth - 24) / naturalWidth)) : narrow ? 0.95 : 1.2;
      const viewport = pdfPage.getViewport({ scale });
      const canvas = canvasRef.current;
      if (!canvas) return;
      const context = canvas.getContext("2d");
      if (!context) return;
      canvas.width = viewport.width;
      canvas.height = viewport.height;
      renderTask = pdfPage.render({ canvasContext: context, viewport });
      await renderTask.promise;
      if (!cancelled) {
        setRenderedPage(target);
        setMessage(`${filename} · PDF page ${target}${pdf.numPages ? ` of ${pdf.numPages}` : ""}`);
      }
    }
    void render().catch((err) => {
      if (!cancelled) setMessage(errorMessage(err));
    });
    return () => {
      cancelled = true;
      renderTask?.cancel();
    };
  }, [client, documentId, filename, large, page]);

  return (
    <section aria-label="PDF page viewer">
      <h2>PDF page</h2>
      <p className="status">{message}</p>
      <div className="pdf-frame" ref={frameRef}>
        <canvas ref={canvasRef} aria-label={pageCount && renderedPage ? `Page ${renderedPage}` : "PDF canvas"} />
      </div>
    </section>
  );
}
