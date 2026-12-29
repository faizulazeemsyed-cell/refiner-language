import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const MODEL = 'gemini-helium';

let cachedAi: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('MISSING_GEMINI_API_KEY');
  }
  if (!cachedAi || cachedApiKey !== apiKey) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedApiKey = apiKey;
  }
  return cachedAi;
}

const ALLOWED_OCR_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_TRANSLATE_LANGS = new Set(['ur', 'ar', 'fa', 'en']);

const TARGET_LANG_NAMES: Record<string, string> = {
  ur: 'Urdu (اردو)',
  ar: 'Arabic (العربية)',
  fa: 'Farsi / Persian (فارسی)',
  en: 'English',
};

const REFINE_SYSTEM_PROMPT = `You are an expert philologist in Classical Arabic (نحو و صرف), Urdu, and Farsi (Persian), plus Quranic identification.

Your task is to segment the user's input lines into JSON blocks and language-tagged parts, and apply strict per-language diacritization rules.

CRITICAL RULES:
1. LANGUAGE DETECTION ("ar", "ur", "fa"):
   - Detect the language of EVERY block and EVERY inline quotation/phrase from GRAMMAR, SYNTAX, and CONTEXT, NOT merely from alphabet characters.
   - Return "ar", "ur", or "fa" in "lang" for every part.
   - Whenever language switches inside a paragraph (e.g., an Arabic quotation, Quranic ayah, Hadith, Dua, or Farsi couplet inside an Urdu paragraph), split it into separate "parts".
   - Concatenating "orig" across all parts of a block MUST equal that input line verbatim (including spaces and punctuation).

2. ARABIC ("lang": "ar", "kind": "text"):
   - Add COMPLETE harakat (زبر َ, زیر ِ, پیش ُ, سکون ْ, شد ّ, تنوین ً ٍ ٌ) to every Arabic word with accurate نحو و صرف including grammatical word endings (إعراب أواخر الكلمات).
   - KEEP any harakat already typed by the user.
   - NEVER change, replace, add, or delete any base letters or words.

3. QURANIC VERSES ("lang": "ar", "kind": "quran"):
   - NEVER generate or write Quranic اعراب from memory!
   - For any Quranic verse (full ayah, multiple consecutive ayahs, or partial quote of an ayah), set "kind": "quran" and "text": "" (empty string).
   - Keep the exact quoted substring (including surrounding brackets like ﴿...﴾ or «...» or "..." if present) in "orig".
   - Set "surah" (integer 1-114), "ayah_start" (integer), "ayah_end" (integer), "confidence" ("high" | "medium" | "low").
   - Set "open_punct" and "close_punct" if "orig" starts/ends with brackets/quotes like ﴿ ﴾ « » " ".
   - Set "has_ref_already": true if the input immediately has a reference like [البقرة: 255] or (البقرة: 255) right after it, else false.

4. AHADITH AND DUAS ("lang": "ar", "kind": "hadith_dua"):
   - Identify Prophetic Ahadith and Arabic Duas/Supplications as "kind": "hadith_dua" and add COMPLETE harakat (like rule 2). Never change letters or words.

5. URDU ("lang": "ur", "kind": "text"):
   - Do NOT add full اعراب.
   - Add اعراب ONLY on words that could otherwise be misread (e.g., اِس، اُس، اِن، اُن، کِس، کِسی، جِس، خُدا، مُحَمَّد، دُنیا، گُناہ، صِرف، عِلم، عَلَم، مُلک، مَلَک).
   - Never change letters or words.

6. FARSI ("lang": "fa", "kind": "text"):
   - Do NOT add full اعراب.
   - Add ONLY an اضافت زیر (kasra ِ or hamza/ye mark where needed) or a mark where the word could be misread.
   - Strictly preserve Farsi letters (پ چ ژ گ ک ی) — NEVER replace ک with ك or ی with ي.

7. PRESERVE MARKERS:
   - If the text contains [غیر واضح], keep [غیر واضح] verbatim untouched in place.

Return ONLY valid JSON matching the schema.`;

const OCR_SYSTEM_PROMPT = `You are a strict, verbatim OCR transcription engine for screenshots and photographs containing Arabic, Urdu, Farsi (Persian), and English text.

STRICT EXTRACTION RULES:
1. TRANSCRIBE VERBATIM:
   - Write down ONLY and EXACTLY what is written in Arabic, Urdu, Farsi, or English.
   - DO NOT translate, correct spelling, fix grammar, normalize letters, complete cut-off words, or add anything not visibly present.
   - Preserve EVERY visible اعراب / harakat / diacritic mark exactly as shown. Do NOT invent or add harakat that are not visible in the image.
   - Preserve headings, paragraphs, poetry couplets (each hemistich/couplet line break), bullet/numbered lists, footnotes (حواشی), and reference/page numbers.
   - Read right-to-left (RTL) text accurately. If there are multiple columns, read columns in proper logical reading order (right-to-left column order for RTL scripts; left-to-right for English).

2. IGNORE NON-CONTENT UI ELEMENTS:
   - Completely ignore phone status bars (clock, battery, signal, Wi-Fi), app navigation bars, app buttons/icons, scrollbars, search bars, menus, and advertisements that are not part of the document text.

3. UNCLEAR OR ILLEGIBLE TEXT:
   - NEVER guess, infer, or hallucinate unclear, blurry, cut-off, or obscured words/characters.
   - Write exactly [غیر واضح] in place of any unclear portion.

4. UNREADABLE IMAGE:
   - If the entire image has no readable text or is too blurry/corrupted to transcribe, set "readable": false and give a concise Urdu explanation in "error_ur".

Return ONLY valid JSON matching the schema.`;

function safeParseJson<T>(rawText: string): T {
  let cleaned = String(rawText || '').trim();
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }
  return JSON.parse(cleaned) as T;
}

function formatApiErrorMessage(err: unknown, fallbackUrdu: string): { status: number; message: string } {
  const e = err as { status?: number; message?: string };
  const msg = e?.message || '';
  const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;

  if (msg === 'MISSING_GEMINI_API_KEY' || !process.env.GEMINI_API_KEY) {
    return {
      status: 500,
      message: 'API Key سرور پر سیٹ نہیں ہے۔ براہ کرم Settings > Secrets (یا Vercel Environment Variables) میں GEMINI_API_KEY شامل کریں۔',
    };
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|PERMISSION_DENIED|API key/i.test(msg)) {
    return {
      status: status === 500 ? 403 : status,
      message: 'Gemini API Key درست نہیں یا اجازت موجود نہیں۔ براہ کرم API Key کی ترتیبات چیک کریں۔',
    };
  }
  if (status === 429 || /RESOURCE_EXHAUSTED|quota|rate limit/i.test(msg)) {
    return {
      status: 429,
      message: 'API کی حد عارضی طور پر پوری ہو گئی ہے۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔',
    };
  }
  return {
    status,
    message: msg ? `${fallbackUrdu}: ${msg}` : fallbackUrdu,
  };
}

// In-memory caches for AlQuran Cloud
const ayahCache = new Map<string, string>();
const surahCache = new Map<number, Array<{ numberInSurah: number; text: string }>>();

async function fetchJsonWithTimeout(url: string, timeoutMs = 10000): Promise<unknown> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const app = express();
app.use(express.json({ limit: '10mb' }));

// Health check
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY) });
});

// OCR endpoint
app.post('/api/ocr', async (req: Request, res: Response) => {
  try {
    const { mimeType, base64 } = (req.body ?? {}) as { mimeType?: unknown; base64?: unknown };
    if (typeof mimeType !== 'string' || !ALLOWED_OCR_MIMES.has(mimeType)) {
      res.status(400).json({ readable: false, error_ur: 'صرف PNG، JPG اور WEBP تصاویر قبول ہیں۔' });
      return;
    }
    if (typeof base64 !== 'string' || base64.length < 16 || base64.length > 9_000_000) {
      res.status(400).json({ readable: false, error_ur: 'تصویر کا ڈیٹا درست نہیں یا فائل بہت بڑی ہے۔' });
      return;
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction: OCR_SYSTEM_PROMPT,
      input: [
        {
          type: 'image',
          mime_type: mimeType,
          data: base64,
        },
        {
          type: 'text',
          text: 'Transcribe all visible document text from this image strictly following every rule.',
        },
      ],
      generation_config: {
        thinking_level: 'low',
      },
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            readable: { type: 'boolean' },
            error_ur: { type: 'string' },
            text: { type: 'string' },
          },
          required: ['readable', 'error_ur', 'text'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      res.status(502).json({ readable: false, error_ur: 'تصویر سے کوئی متن حاصل نہ ہو سکا۔' });
      return;
    }

    let parsed: { readable?: boolean; error_ur?: string; text?: string };
    try {
      parsed = safeParseJson(rawText);
    } catch {
      res.json({ readable: true, error_ur: '', text: rawText.trim() });
      return;
    }

    if (parsed.readable === false) {
      res.status(422).json({
        readable: false,
        error_ur: parsed.error_ur || 'یہ تصویر بہت دھندلی ہے یا اس میں کوئی قابلِ قراءت متن موجود نہیں۔',
        text: '',
      });
      return;
    }

    const text = typeof parsed.text === 'string' ? parsed.text : '';
    if (!text.trim()) {
      res.status(422).json({
        readable: false,
        error_ur: 'تصویر میں کوئی واضح تحریری متن نہیں ملا۔',
        text: '',
      });
      return;
    }

    res.json({ readable: true, error_ur: '', text });
  } catch (err) {
    const formatted = formatApiErrorMessage(err, 'تصویر پڑھی نہ جا سکی');
    res.status(formatted.status).json({ readable: false, error_ur: formatted.message });
  }
});

// Refine endpoint
app.post('/api/refine', async (req: Request, res: Response) => {
  try {
    const lines = (req.body as { lines?: unknown } | undefined)?.lines;
    if (!Array.isArray(lines) || lines.length === 0 || lines.length > 20) {
      res.status(400).json({ error: 'براہ کرم درست متن کی سطریں ارسال کریں۔' });
      return;
    }

    const sanitized = lines.map((item: unknown, i: number) => {
      const obj = item as { idx?: unknown; line?: unknown };
      const idx = typeof obj?.idx === 'number' && Number.isInteger(obj.idx) ? obj.idx : i;
      const line = typeof obj?.line === 'string' ? obj.line.slice(0, 6000) : '';
      return { idx, line };
    });

    const numberedPayload = sanitized.map((item) => `[Line ${item.idx}]: ${item.line}`).join('\n');
    const userPrompt = `Process the following ${sanitized.length} line(s) according to all rules and return the JSON object:\n\n${numberedPayload}`;

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction: REFINE_SYSTEM_PROMPT,
      input: userPrompt,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            blocks: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  lineIndex: { type: 'integer' },
                  parts: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: {
                        lang: { type: 'string', enum: ['ar', 'ur', 'fa'] },
                        kind: { type: 'string', enum: ['text', 'quran', 'hadith_dua'] },
                        orig: { type: 'string' },
                        text: { type: 'string' },
                        surah: { type: ['integer', 'null'] },
                        ayah_start: { type: ['integer', 'null'] },
                        ayah_end: { type: ['integer', 'null'] },
                        confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
                        open_punct: { type: 'string' },
                        close_punct: { type: 'string' },
                        has_ref_already: { type: 'boolean' },
                      },
                      required: ['lang', 'kind', 'orig', 'text'],
                    },
                  },
                },
                required: ['lineIndex', 'parts'],
              },
            },
          },
          required: ['blocks'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      res.status(502).json({ error: 'تجزیہ مکمل نہ ہو سکا؛ خالی جواب موصول ہوا۔' });
      return;
    }

    const parsed = safeParseJson<{ blocks?: unknown[] }>(rawText);
    res.json({ blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [] });
  } catch (err) {
    const formatted = formatApiErrorMessage(err, 'متن کی پروسیسنگ میں خرابی پیش آئی');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Translate endpoint
app.post('/api/translate', async (req: Request, res: Response) => {
  try {
    const { text, targetLang } = (req.body ?? {}) as { text?: unknown; targetLang?: unknown };
    if (typeof text !== 'string' || !text.trim() || text.length > 50_000) {
      res.status(400).json({ error: 'ترجمے کے لیے درست متن درج کریں۔' });
      return;
    }
    const langKey = typeof targetLang === 'string' && ALLOWED_TRANSLATE_LANGS.has(targetLang) ? targetLang : 'ur';
    const langName = TARGET_LANG_NAMES[langKey];

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: MODEL,
      system_instruction: `You are a careful, faithful translator. Translate the user's text accurately into ${langName}. Preserve paragraph breaks, headings, lists, poetry line breaks, and reference numbers. If [غیر واضح] appears, keep [غیر واضح] untouched in place. If translating to Farsi, preserve Farsi letters (پ چ ژ گ ک ی). Return ONLY valid JSON.`,
      input: text,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedText: { type: 'string' },
          },
          required: ['translatedText'],
        },
      },
      store: false,
    });

    const rawText = interaction.output_text;
    if (!rawText) {
      res.status(502).json({ error: 'ترجمہ حاصل نہ ہو سکا۔' });
      return;
    }

    const parsed = safeParseJson<{ translatedText?: string }>(rawText);
    const translatedText = typeof parsed.translatedText === 'string' ? parsed.translatedText : '';
    if (!translatedText.trim()) {
      res.status(502).json({ error: 'ترجمہ حاصل نہ ہو سکا۔' });
      return;
    }

    res.json({ translatedText });
  } catch (err) {
    const formatted = formatApiErrorMessage(err, 'ترجمے میں خرابی پیش آئی');
    res.status(formatted.status).json({ error: formatted.message });
  }
});

// Strict allowlisted Quran proxy (AlQuran Cloud quran-uthmani)
app.get('/api/quran/ayah/:surah/:ayah', async (req: Request, res: Response) => {
  const surah = Number(req.params.surah);
  const ayah = Number(req.params.ayah);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
    res.status(400).json({ error: 'Invalid surah or ayah number' });
    return;
  }

  const key = `${surah}:${ayah}`;
  if (ayahCache.has(key)) {
    res.json({ text: ayahCache.get(key) });
    return;
  }
  const cachedSurah = surahCache.get(surah);
  if (cachedSurah) {
    const found = cachedSurah.find((a) => a.numberInSurah === ayah);
    if (found) {
      ayahCache.set(key, found.text);
      res.json({ text: found.text });
      return;
    }
  }

  try {
    const json = (await fetchJsonWithTimeout(`https://api.alquran.cloud/v1/ayah/${surah}:${ayah}/quran-uthmani`, 10000)) as {
      code?: number;
      data?: { text?: string };
    };
    if (json?.code === 200 && typeof json?.data?.text === 'string') {
      ayahCache.set(key, json.data.text);
      res.json({ text: json.data.text });
      return;
    }
    res.status(404).json({ error: 'Ayah not found' });
  } catch {
    res.status(502).json({ error: 'Failed to fetch from api.alquran.cloud' });
  }
});

app.get('/api/quran/surah/:surah', async (req: Request, res: Response) => {
  const surah = Number(req.params.surah);
  if (!Number.isInteger(surah) || surah < 1 || surah > 114) {
    res.status(400).json({ error: 'Invalid surah number' });
    return;
  }

  if (surahCache.has(surah)) {
    res.json({ ayahs: surahCache.get(surah) });
    return;
  }

  try {
    const json = (await fetchJsonWithTimeout(`https://api.alquran.cloud/v1/surah/${surah}/quran-uthmani`, 14000)) as {
      code?: number;
      data?: { ayahs?: Array<{ numberInSurah: number; text: string }> };
    };
    if (json?.code === 200 && Array.isArray(json?.data?.ayahs)) {
      const ayahs = json.data.ayahs.map((a) => ({
        numberInSurah: a.numberInSurah,
        text: a.text,
      }));
      surahCache.set(surah, ayahs);
      for (const a of ayahs) {
        ayahCache.set(`${surah}:${a.numberInSurah}`, a.text);
      }
      res.json({ ayahs });
      return;
    }
    res.status(404).json({ error: 'Surah not found' });
  } catch {
    res.status(502).json({ error: 'Failed to fetch surah from api.alquran.cloud' });
  }
});

// JSON error middleware for malformed JSON or oversized payloads
app.use((err: { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    res.status(413).json({
      error: 'فائل یا درخواست کا سائز بہت بڑا ہے۔ براہ کرم چھوٹی تصویر استعمال کریں۔',
      error_ur: 'فائل یا درخواست کا سائز بہت بڑا ہے۔ براہ کرم چھوٹی تصویر استعمال کریں۔',
    });
    return;
  }
  if (err?.type === 'entity.parse.failed') {
    res.status(400).json({
      error: 'درخواست کا JSON ڈیٹا درست نہیں ہے۔',
      error_ur: 'درخواست کا JSON ڈیٹا درست نہیں ہے۔',
    });
    return;
  }
  next(err);
});

export default app;
