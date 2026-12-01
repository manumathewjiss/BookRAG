"""Supported answer languages and separate saved-answer namespaces."""

from .question_match import ANSWER_PIPELINE_VERSION

from typing import Literal

AnswerLanguage = Literal[
    "en", "hi", "sa", "es", "ta", "te", "ml", "bn", "fr", "it", "gu", "kn", "zh", "pt", "ja",
    "ar", "de", "nl", "ko", "ru", "uk", "tr", "el", "he", "fa", "ur", "pa", "mr", "ne", "si",
    "th", "vi", "id", "ms", "sw", "pl", "ro", "cs", "hu", "sv", "da", "no", "fi",
]

LANGUAGE_NAMES = {
    "en": "English", "hi": "Hindi", "sa": "Sanskrit", "es": "Spanish",
    "ta": "Tamil", "te": "Telugu", "ml": "Malayalam", "bn": "Bengali",
    "fr": "French", "it": "Italian", "gu": "Gujarati", "kn": "Kannada",
    "zh": "Simplified Chinese", "pt": "Portuguese", "ja": "Japanese",
    "ar": "Arabic", "de": "German", "nl": "Dutch", "ko": "Korean",
    "ru": "Russian", "uk": "Ukrainian", "tr": "Turkish", "el": "Greek",
    "he": "Hebrew", "fa": "Persian", "ur": "Urdu", "pa": "Punjabi",
    "mr": "Marathi", "ne": "Nepali", "si": "Sinhala", "th": "Thai",
    "vi": "Vietnamese", "id": "Indonesian", "ms": "Malay", "sw": "Swahili",
    "pl": "Polish", "ro": "Romanian", "cs": "Czech", "hu": "Hungarian",
    "sv": "Swedish", "da": "Danish", "no": "Norwegian", "fi": "Finnish",
}


def script_language(text: str) -> str | None:
    """Recognize scripts unique to one supported language; Latin and Devanagari need context."""
    blocks = {
        "ml": (0x0D00, 0x0D7F), "ta": (0x0B80, 0x0BFF),
        "te": (0x0C00, 0x0C7F), "bn": (0x0980, 0x09FF),
        "gu": (0x0A80, 0x0AFF), "kn": (0x0C80, 0x0CFF),
        "ja": (0x3040, 0x30FF),
        "ko": (0xAC00, 0xD7AF),
        "el": (0x0370, 0x03FF), "he": (0x0590, 0x05FF),
        "si": (0x0D80, 0x0DFF), "th": (0x0E00, 0x0E7F),
        "pa": (0x0A00, 0x0A7F),
    }
    found = {code for char in text for code, (start, end) in blocks.items() if start <= ord(char) <= end}
    return next(iter(found)) if len(found) == 1 else None

REFUSALS = {
    "en": "The supplied passages do not confirm the answer to this question.",
    "hi": "दिए गए अंशों से इस प्रश्न के उत्तर की पुष्टि नहीं होती।",
    "sa": "प्रदत्ताः पाठांशाः अस्य प्रश्नस्य उत्तरं न पुष्टयन्ति।",
    "es": "Los pasajes proporcionados no confirman la respuesta a esta pregunta.",
    "ta": "கொடுக்கப்பட்ட பகுதிகள் இந்தக் கேள்விக்கான பதிலை உறுதிப்படுத்தவில்லை.",
    "te": "ఇచ్చిన పాఠ్య భాగాలు ఈ ప్రశ్నకు సమాధానాన్ని నిర్ధారించలేదు.",
    "ml": "നൽകിയ ഭാഗങ്ങൾ ഈ ചോദ്യത്തിനുള്ള ഉത്തരം സ്ഥിരീകരിക്കുന്നില്ല.",
    "bn": "দেওয়া অংশগুলো এই প্রশ্নের উত্তর নিশ্চিত করে না।",
    "fr": "Les passages fournis ne confirment pas la réponse à cette question.",
    "it": "I passaggi forniti non confermano la risposta a questa domanda.",
    "gu": "આપેલા અંશો આ પ્રશ્નના જવાબની પુષ્ટિ કરતા નથી.",
    "kn": "ಒದಗಿಸಿದ ಭಾಗಗಳು ಈ ಪ್ರಶ್ನೆಗೆ ಉತ್ತರವನ್ನು ದೃಢೀಕರಿಸುವುದಿಲ್ಲ.",
    "zh": "提供的段落无法证实这个问题的答案。",
    "pt": "Os trechos fornecidos não confirmam a resposta a esta pergunta.",
    "ja": "提示された文章からは、この質問の答えを確認できません。",
    "ar": "المقاطع المقدمة لا تؤكد الإجابة عن هذا السؤال.",
    "de": "Die bereitgestellten Textstellen bestätigen die Antwort auf diese Frage nicht.",
    "nl": "De aangeleverde passages bevestigen het antwoord op deze vraag niet.",
    "ko": "제공된 구절만으로는 이 질문의 답을 확인할 수 없습니다.",
    "ru": "Предоставленные отрывки не подтверждают ответ на этот вопрос.",
    "uk": "Надані уривки не підтверджують відповідь на це запитання.",
    "tr": "Verilen pasajlar bu sorunun yanıtını doğrulamıyor.",
    "el": "Τα αποσπάσματα που δόθηκαν δεν επιβεβαιώνουν την απάντηση σε αυτή την ερώτηση.",
    "he": "הקטעים שסופקו אינם מאשרים את התשובה לשאלה זו.",
    "fa": "بخش‌های ارائه‌شده پاسخ این پرسش را تأیید نمی‌کنند.",
    "ur": "فراہم کردہ اقتباسات اس سوال کے جواب کی تصدیق نہیں کرتے۔",
    "pa": "ਦਿੱਤੇ ਅੰਸ਼ ਇਸ ਸਵਾਲ ਦੇ ਜਵਾਬ ਦੀ ਪੁਸ਼ਟੀ ਨਹੀਂ ਕਰਦੇ।",
    "mr": "दिलेल्या उताऱ्यांमधून या प्रश्नाच्या उत्तराची पुष्टी होत नाही.",
    "ne": "दिइएका अंशहरूले यस प्रश्नको उत्तर पुष्टि गर्दैनन्।",
    "si": "සපයා ඇති උපුටා ගැනීම් මෙම ප්‍රශ්නයට පිළිතුර තහවුරු නොකරයි.",
    "th": "ข้อความที่ให้มายังไม่ยืนยันคำตอบสำหรับคำถามนี้",
    "vi": "Các đoạn trích được cung cấp không xác nhận câu trả lời cho câu hỏi này.",
    "id": "Kutipan yang diberikan tidak mengonfirmasi jawaban atas pertanyaan ini.",
    "ms": "Petikan yang diberikan tidak mengesahkan jawapan kepada soalan ini.",
    "sw": "Vifungu vilivyotolewa havithibitishi jibu la swali hili.",
    "pl": "Podane fragmenty nie potwierdzają odpowiedzi na to pytanie.",
    "ro": "Pasajele furnizate nu confirmă răspunsul la această întrebare.",
    "cs": "Poskytnuté úryvky nepotvrzují odpověď na tuto otázku.",
    "hu": "A megadott részletek nem támasztják alá a választ erre a kérdésre.",
    "sv": "De angivna textavsnitten bekräftar inte svaret på den här frågan.",
    "da": "De angivne tekststykker bekræfter ikke svaret på dette spørgsmål.",
    "no": "De oppgitte tekstutdragene bekrefter ikke svaret på dette spørsmålet.",
    "fi": "Annetut katkelmat eivät vahvista vastausta tähän kysymykseen.",
}


def answer_pipeline_version(language: AnswerLanguage) -> str:
    # Preserve all existing English saved answers. The unique index already
    # includes pipeline_version, so each other language gets a separate key.
    return ANSWER_PIPELINE_VERSION if language == "en" else f"{ANSWER_PIPELINE_VERSION}+answer-{language}-v1"
