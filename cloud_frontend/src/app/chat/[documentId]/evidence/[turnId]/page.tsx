import { AppShell } from "@/components/AppShell";
import { AnswerEvidence } from "@/components/AnswerEvidence";

export default async function EvidencePage({ params }: {
  params: Promise<{ documentId: string; turnId: string }>;
}) {
  const { documentId, turnId } = await params;
  return <AppShell><AnswerEvidence documentId={documentId} turnId={turnId} /></AppShell>;
}
