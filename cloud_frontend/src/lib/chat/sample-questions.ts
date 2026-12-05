import type { Document } from "@/lib/api/types";

export function sampleQuestionsFor(doc: Document): string[] {
  const name = `${doc.title} ${doc.filename}`.toLowerCase();
  if (name.includes("bhagavad") || name.includes("gita")) return [
    "Why does Arjuna hesitate before the battle?",
    "What does Krishna say about the nature of the soul?",
    "How does this book explain karma yoga?",
    "What does Krishna teach about devotion in chapter 12?",
    "What does Krishna tell Arjuna about surrender in chapter 18?",
  ];
  if (name.includes("am systems") || name.includes("alternative medicine")) return [
    "Which medical systems does this book discuss under AYUSH?",
    "How does the book describe the difference between acupuncture and dry needling?",
    "What does the book say about yoga and naturopathy?",
    "Which alternative medicine techniques are discussed in this book?",
    "What limitations of the evidence does the book mention?",
  ];
  return [
    `What are the main topics covered in ${doc.title}?`,
    `Summarize the introduction of ${doc.title}.`,
    `Which key terms does ${doc.title} define?`,
    `What examples does ${doc.title} use to explain its main ideas?`,
    `What conclusions does ${doc.title} reach?`,
  ];
}
