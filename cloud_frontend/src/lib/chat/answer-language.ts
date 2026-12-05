export const ANSWER_LANGUAGES = {
  en: "English",
  hi: "Hindi",
  sa: "Sanskrit",
  es: "Spanish",
  ta: "Tamil",
  te: "Telugu",
  ml: "Malayalam",
  bn: "Bengali",
  fr: "French",
  it: "Italian",
  gu: "Gujarati",
  kn: "Kannada",
  zh: "Chinese (Simplified)",
  pt: "Portuguese",
  ja: "Japanese",
  ar: "Arabic",
  de: "German",
  nl: "Dutch",
  ko: "Korean",
  ru: "Russian",
  uk: "Ukrainian",
  tr: "Turkish",
  el: "Greek",
  he: "Hebrew",
  fa: "Persian",
  ur: "Urdu",
  pa: "Punjabi",
  mr: "Marathi",
  ne: "Nepali",
  si: "Sinhala",
  th: "Thai",
  vi: "Vietnamese",
  id: "Indonesian",
  ms: "Malay",
  sw: "Swahili",
  pl: "Polish",
  ro: "Romanian",
  cs: "Czech",
  hu: "Hungarian",
  sv: "Swedish",
  da: "Danish",
  no: "Norwegian",
  fi: "Finnish",
} as const;

export type AnswerLanguage = keyof typeof ANSWER_LANGUAGES;

export const SORTED_LANGUAGE_OPTIONS = Object.entries(ANSWER_LANGUAGES)
  .map(([value, label]) => ({ value, label }))
  .sort((a, b) => a.label.localeCompare(b.label, "en"));

export function isAnswerLanguage(value: unknown): value is AnswerLanguage {
  return typeof value === "string" && Object.hasOwn(ANSWER_LANGUAGES, value);
}

export function loadAnswerLanguage(userId: string): AnswerLanguage {
  if (typeof window === "undefined") return "en";
  try {
    const value = window.localStorage.getItem(`bookrag.answer-language.${userId}`);
    return isAnswerLanguage(value) ? value : "en";
  } catch {
    return "en";
  }
}

export function saveAnswerLanguage(userId: string, language: AnswerLanguage): void {
  try {
    window.localStorage.setItem(`bookrag.answer-language.${userId}`, language);
  } catch {
    // A disabled browser store should not prevent asking a question.
  }
}

export function loadQuestionLanguage(userId: string): AnswerLanguage {
  if (typeof window === "undefined") return "en";
  try {
    const value = window.localStorage.getItem(`bookrag.question-language.${userId}`);
    return isAnswerLanguage(value) ? value : "en";
  } catch {
    return "en";
  }
}

export function saveQuestionLanguage(userId: string, language: AnswerLanguage): void {
  try {
    window.localStorage.setItem(`bookrag.question-language.${userId}`, language);
  } catch {
    // A disabled browser store should not prevent asking a question.
  }
}
