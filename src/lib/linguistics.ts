import type { AppearanceSettings, DiffToken, PartDiff, ProcessedPart, RawAiPart } from './types';

export const DEFAULT_APPEARANCE: AppearanceSettings = {
  ar: {
    font: "'Amiri', 'Traditional Arabic', serif",
    size: 18,
    color: '#c00000',
  },
  ur: {
    font: "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif",
    size: 16,
    color: '#000000',
  },
  fa: {
    font: "'Noto Naskh Arabic', 'Tahoma', sans-serif",
    size: 16,
    color: '#0044cc',
  },
};

export const FONT_OPTIONS: Record<'ar' | 'ur' | 'fa', Array<{ label: string; value: string }>> = {
  ar: [
    { label: 'Amiri (Traditional Arabic fallback)', value: "'Amiri', 'Traditional Arabic', serif" },
    { label: 'Traditional Arabic', value: "'Traditional Arabic', 'Amiri', serif" },
    { label: 'Scheherazade New', value: "'Scheherazade New', serif" },
    { label: 'Noto Naskh Arabic', value: "'Noto Naskh Arabic', serif" },
  ],
  ur: [
    { label: 'Jameel Noori Nastaleeq', value: "'Jameel Noori Nastaleeq', 'Noto Nastaliq Urdu', serif" },
    { label: 'Noto Nastaliq Urdu', value: "'Noto Nastaliq Urdu', serif" },
    { label: 'Urdu Typesetting', value: "'Urdu Typesetting', 'Jameel Noori Nastaleeq', serif" },
  ],
  fa: [
    { label: 'Noto Naskh Arabic', value: "'Noto Naskh Arabic', 'Tahoma', sans-serif" },
    { label: 'Amiri', value: "'Amiri', serif" },
    { label: 'Tahoma', value: "'Tahoma', sans-serif" },
  ],
};

export const SURAH_NAMES_AR: readonly string[] = [
  '', 'الفاتحة', 'البقرة', 'آل عمران', 'النساء', 'المائدة', 'الأنعام', 'الأعراف', 'الأنفال', 'التوبة', 'يونس',
  'هود', 'يوسف', 'الرعد', 'إبراهيم', 'الحجر', 'النحل', 'الإسراء', 'الكهف', 'مريم', 'طه',
  'الأنبياء', 'الحج', 'المؤمنون', 'النور', 'الفرقان', 'الشعراء', 'النمل', 'القصص', 'العنكبوت', 'الروم',
  'لقمان', 'السجدة', 'الأحزاب', 'سبأ', 'فاطر', 'يس', 'الصافات', 'ص', 'الزمر', 'غافر',
  'فصلت', 'الشورى', 'الزخرف', 'الدخان', 'الجاثية', 'الأحقاف', 'محمد', 'الفتح', 'الحجرات', 'ق',
  'الذاريات', 'الطور', 'النجم', 'القمر', 'الرحمن', 'الواقعة', 'الحديد', 'المجادلة', 'الحشر', 'الممتحنة',
  'الصف', 'الجمعة', 'المنافقون', 'التغابن', 'الطلاق', 'التحريم', 'الملك', 'القلم', 'الحاقة', 'المعارج',
  'نوح', 'الجن', 'المزمل', 'المدثر', 'القيامة', 'الإنسان', 'المرسلات', 'النبأ', 'النازعات', 'عبس',
  'التكوير', 'الانفطار', 'المطففين', 'الانشقاق', 'البروج', 'الطارق', 'الأعلى', 'الغاشية', 'الفجر', 'البلد',
  'الشمس', 'الليل', 'الضحى', 'الشرح', 'التين', 'العلق', 'القدر', 'البينة', 'الزلزلة', 'العاديات',
  'القارعة', 'التكاثر', 'العصر', 'الهمزة', 'الفيل', 'قريش', 'الماعون', 'الكوثر', 'الكافرون', 'النصر',
  'المسد', 'الإخلاص', 'الفلق', 'الناس',
];

export const SAMPLE_TEXT = `اس مضمون میں ہم عربی، اردو اور فارسی کی چند اہم مثالیں دیکھیں گے۔
قرآن مجید میں اللہ تعالی کا ارشاد ہے: "الله لا إله إلا هو الحي القيوم لا تأخذه سنة ولا نوم" اور دوسری جگہ فرمایا: ﴿قل هو الله أحد﴾۔
حدیث نبوی ﷺ میں آتا ہے: إنما الأعمال بالنيات وإنما لكل امرئ ما نوى۔
خدا کے فضل سے کسی شخص کو اس دنیا میں مایوس نہیں ہونا چاہیے، اور دعا مانگنی چاہیے: اللهم إني أسألك علما نافعا ورزقا طيبا وعملا متقبلا۔
فارسی ادب میں شیخ سعدی فرماتے ہیں: بنی آدم اعضای یکدیگرند کہ در آفرینش ز یک گوہرند۔ نیز کتاب فارسی میں گفتار نیک و کردار نیک کی اہمیت بیان کی گئی ہے۔`;

const RE_ALL_DIACRITICS = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u0610-\u0614]/g;
const RE_DIACRITIC_CHAR = /[\u064B-\u065F\u0670\u06D6-\u06ED\u0610-\u0614]/;
const RE_STANDALONE_WAQF = /^[\u06D6-\u06ED۞۩]+$/;
const RE_ONLY_PUNCT = /^[\s،؛؟.,!:"'«»()\[\]{}﴿﴾۞\-–—/\\…•*]+$/;
const RE_HONORIFIC_LIGATURES = /[ﷺﷻ﷽ﷴؐؑؒؓؔ]/g;

const HONORIFIC_PHRASES = [
  'صلي الله عليه وسلم', 'صلى الله عليه وسلم', 'صلى الله عليه واله وسلم', 'صلي الله عليه واله وسلم',
  'صلی اللہ علیہ وسلم', 'صلی اللہ علیہ وآلہ وسلم', 'صل الله عليه وسلم',
  'عليه السلام', 'علیہ السلام', 'عليها السلام', 'علیہا السلام', 'عليهم السلام', 'علیہم السلام', 'عليهما السلام',
  'رضي الله عنه', 'رضی اللہ عنہ', 'رضي الله عنها', 'رضی اللہ عنہا', 'رضي الله عنهم', 'رضی اللہ عنہم', 'رضي الله عنهما',
  'رحمه الله', 'رحمہ اللہ', 'رحمۃ اللہ علیہ', 'رحمه الله عليه', 'رحمهم الله', 'رحمها الله',
  'عز وجل', 'عزوجل', 'جل جلاله', 'سبحانه وتعالى', 'سبحانہ و تعالی', 'تبارك وتعالى',
  'تعالى', 'تعالی', 'حفظه الله', 'دامت بركاتهم', 'قدس سره',
  'ص', 'ع', 'رض', 'رح', 'ج',
];

export function stripForGeneralCompare(word: string): string {
  return String(word || '')
    .replace(RE_ALL_DIACRITICS, '')
    .replace(RE_HONORIFIC_LIGATURES, '')
    .replace(/[\u200C\u200D]/g, '')
    .replace(/[،؛؟.,!:"'«»()\[\]{}﴿﴾۞\-–—/\\…•*]/g, '')
    .trim();
}

function normalizeHonorificPhrase(str: string): string {
  return stripForGeneralCompare(str)
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ىيی]/g, 'ي')
    .replace(/[ہھهة]/g, 'ه')
    .replace(/[کك]/g, 'ك')
    .replace(/\s+/g, ' ')
    .trim();
}

const HONORIFIC_SET = new Set(HONORIFIC_PHRASES.map(normalizeHonorificPhrase));

export function tokenizeTextPreserving(str: string): string[] {
  const regex = /(\[غیر واضح\]|\s+|[،؛؟.,!:"'«»()\[\]{}﴿﴾۞\-–—/\\…•*]+|[^\s،؛؟.,!:"'«»()\[\]{}﴿﴾۞\-–—/\\…•*]+)/g;
  const tokens: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = regex.exec(str)) !== null) {
    tokens.push(m[0]);
  }
  return tokens;
}

interface ComparableWord {
  raw: string;
  rawIdx: number;
  clean: string;
  normHon: string;
  exempt: boolean;
}

function extractComparableWords(str: string): { rawTokens: string[]; words: ComparableWord[] } {
  const rawTokens = tokenizeTextPreserving(str);
  const words: ComparableWord[] = [];

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (/^\s+$/.test(tok) || RE_ONLY_PUNCT.test(tok) || tok === '[غیر واضح]') continue;
    const clean = stripForGeneralCompare(tok);
    if (!clean) continue;
    words.push({
      raw: tok,
      rawIdx: i,
      clean,
      normHon: normalizeHonorificPhrase(tok),
      exempt: false,
    });
  }

  for (let i = 0; i < words.length; i++) {
    if (words[i].exempt) continue;
    for (let len = 5; len >= 1; len--) {
      if (i + len > words.length) continue;
      if (len === 1 && ['ص', 'ع', 'رض', 'رح', 'ج'].includes(words[i].normHon)) {
        const prevTok = rawTokens[words[i].rawIdx - 1] || '';
        const nextTok = rawTokens[words[i].rawIdx + 1] || '';
        if (!(/[(\[]/.test(prevTok) && /[)\]]/.test(nextTok))) continue;
      }
      const joined = words.slice(i, i + len).map((w) => w.normHon).join(' ');
      if (HONORIFIC_SET.has(joined)) {
        for (let k = 0; k < len; k++) words[i + k].exempt = true;
        break;
      }
    }
  }

  return { rawTokens, words };
}

/** Rule 2: Keep any harakat already typed by the user on non-Quranic Arabic text */
export function preserveTypedHarakat(origStr: string, aiStr: string): string {
  const origTokens = tokenizeTextPreserving(origStr);
  const aiTokens = tokenizeTextPreserving(aiStr);
  if (origTokens.length !== aiTokens.length) return aiStr;

  const parseLetters = (word: string) => {
    const out: Array<{ base: string; marks: string }> = [];
    for (const ch of word) {
      if (RE_DIACRITIC_CHAR.test(ch)) {
        if (out.length) out[out.length - 1].marks += ch;
      } else {
        out.push({ base: ch, marks: '' });
      }
    }
    return out;
  };

  return origTokens
    .map((oTok, idx) => {
      const aTok = aiTokens[idx];
      if (/^\s+$/.test(oTok) || RE_ONLY_PUNCT.test(oTok) || oTok === '[غیر واضح]') return aTok;
      if (!RE_DIACRITIC_CHAR.test(oTok)) return aTok;

      const oLetters = parseLetters(oTok);
      const aLetters = parseLetters(aTok);
      if (oLetters.length !== aLetters.length) return aTok;
      for (let i = 0; i < oLetters.length; i++) {
        if (oLetters[i].base !== aLetters[i].base) return aTok;
      }

      return oLetters
        .map((ol, i) => {
          const oMarks = ol.marks;
          const aMarks = aLetters[i].marks;
          if (!oMarks) return ol.base + aMarks;

          const hasShaddaO = oMarks.includes('\u0651');
          const hasVowelO = /[\u064B-\u0650\u0652\u0670]/.test(oMarks);
          const hasShaddaA = aMarks.includes('\u0651');
          const vowelA = (aMarks.match(/[\u064B-\u0650\u0652\u0670]/g) || []).join('');

          if (hasShaddaO && hasVowelO) return ol.base + oMarks;
          if (hasShaddaO && !hasVowelO) return ol.base + '\u0651' + vowelA;
          if (!hasShaddaO && hasVowelO) {
            return ol.base + (hasShaddaA ? '\u0651' : '') + oMarks;
          }
          return ol.base + oMarks;
        })
        .join('');
    })
    .join('');
}

/** Rule 6: Strictly preserve Farsi letters (پ چ ژ گ ک ی) */
export function enforceFarsiLetters(text: string): string {
  return String(text || '')
    .replace(/\u0643/g, '\u06A9')
    .replace(/\u064A/g, '\u06CC')
    .replace(/\u0649/g, '\u06CC');
}

/** Rule 3: Uthmani-tolerant canonicalization and alignment */
export function uthmaniCanonical(str: string): string {
  return String(str || '')
    .replace(/[\u064B-\u065F\u0670\u06D6-\u06ED\u0640\u200C\u200D]/g, '')
    .replace(/[أإآٱٲٳٵ]/g, 'ا')
    .replace(/[ىيیئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ة/g, 'ه')
    .replace(/[،؛؟.,!:"'«»()\[\]{}﴿﴾۞\-–—/\\…•*]/g, '');
}

function uthmaniWordDistance(a: string, b: string): number {
  const s1 = uthmaniCanonical(a);
  const s2 = uthmaniCanonical(b);
  if (s1 === s2) return 0;
  const weak = new Set(['ا', 'و', 'ي', 'ء']);
  const charCost = (c: string) => (weak.has(c) ? 0.25 : 1.0);
  const n = s1.length;
  const m = s2.length;
  const dp = Array.from({ length: n + 1 }, () => new Float64Array(m + 1));
  for (let i = 1; i <= n; i++) dp[i][0] = dp[i - 1][0] + charCost(s1[i - 1]);
  for (let j = 1; j <= m; j++) dp[0][j] = dp[0][j - 1] + charCost(s2[j - 1]);
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const subCost =
        s1[i - 1] === s2[j - 1]
          ? 0
          : weak.has(s1[i - 1]) && weak.has(s2[j - 1])
            ? 0.25
            : 1.0;
      dp[i][j] = Math.min(
        dp[i - 1][j] + charCost(s1[i - 1]),
        dp[i][j - 1] + charCost(s2[j - 1]),
        dp[i - 1][j - 1] + subCost
      );
    }
  }
  return dp[n][m];
}

function tokenizeUthmaniAyah(text: string): { raw: string[]; words: Array<{ text: string; rawIdx: number }> } {
  const raw = text.trim().split(/\s+/);
  const words: Array<{ text: string; rawIdx: number }> = [];
  for (let i = 0; i < raw.length; i++) {
    if (RE_STANDALONE_WAQF.test(raw[i])) continue;
    words.push({ text: raw[i], rawIdx: i });
  }
  return { raw, words };
}

function stripLeadingBismillahIfNotQuoted(
  uthmaniText: string,
  surah: number,
  ayahStart: number,
  userWords: string[]
): string {
  if (surah === 1 || surah === 9 || ayahStart !== 1) return uthmaniText;
  const userJoined = userWords.slice(0, 2).map(uthmaniCanonical).join(' ');
  if (userJoined.startsWith('بسم الله')) return uthmaniText;

  const tokens = uthmaniText.trim().split(/\s+/);
  if (tokens.length > 4) {
    const firstFour = tokens.slice(0, 4).map(uthmaniCanonical).join(' ');
    if (firstFour === 'بسم الله الرحمن الرحيم') {
      return tokens.slice(4).join(' ');
    }
  }
  return uthmaniText;
}

interface AlignmentResult {
  confidence: number;
  matchedText: string;
  qMatchedSlice: boolean[];
}

function alignUserQuoteToUthmani(userQuoteRaw: string, uthmaniFullText: string): AlignmentResult {
  const userWords = userQuoteRaw
    .replace(/[﴿﴾«»"'()\[\]،؛؟.,!:]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => uthmaniCanonical(w).length > 0);

  if (userWords.length === 0) return { confidence: 0, matchedText: '', qMatchedSlice: [] };

  const { raw, words: qWords } = tokenizeUthmaniAyah(uthmaniFullText);
  const M = userWords.length;
  const N = qWords.length;
  if (N === 0) return { confidence: 0, matchedText: '', qMatchedSlice: [] };

  const INF = 1e9;
  const dp = Array.from({ length: M + 1 }, () => new Float64Array(N + 1).fill(INF));
  const back: Array<Array<{ pi: number; pj: number; type: string } | null>> = Array.from(
    { length: M + 1 },
    () => new Array(N + 1).fill(null)
  );

  for (let j = 0; j <= N; j++) dp[0][j] = 0;

  for (let i = 1; i <= M; i++) {
    for (let j = 0; j <= N; j++) {
      if (dp[i - 1][j] + 1.0 < dp[i][j]) {
        dp[i][j] = dp[i - 1][j] + 1.0;
        back[i][j] = { pi: i - 1, pj: j, type: 'del_u' };
      }
      if (j === 0) continue;

      if (dp[i][j - 1] + 1.0 < dp[i][j]) {
        dp[i][j] = dp[i][j - 1] + 1.0;
        back[i][j] = { pi: i, pj: j - 1, type: 'skip_q' };
      }

      const d1 = uthmaniWordDistance(userWords[i - 1], qWords[j - 1].text);
      const normLen = Math.max(
        uthmaniCanonical(userWords[i - 1]).length,
        uthmaniCanonical(qWords[j - 1].text).length,
        1
      );
      const stepCost = d1 / Math.max(1, normLen * 0.45);
      if (dp[i - 1][j - 1] + stepCost < dp[i][j]) {
        dp[i][j] = dp[i - 1][j - 1] + stepCost;
        back[i][j] = { pi: i - 1, pj: j - 1, type: 'match' };
      }

      if (i >= 2) {
        const mergedU = userWords[i - 2] + userWords[i - 1];
        const d21 = uthmaniWordDistance(mergedU, qWords[j - 1].text);
        const l21 = Math.max(uthmaniCanonical(mergedU).length, 1);
        const cost21 = d21 / Math.max(1, l21 * 0.45);
        if (dp[i - 2][j - 1] + cost21 < dp[i][j]) {
          dp[i][j] = dp[i - 2][j - 1] + cost21;
          back[i][j] = { pi: i - 2, pj: j - 1, type: 'merge_u2q1' };
        }
      }

      if (j >= 2) {
        const mergedQ = qWords[j - 2].text + qWords[j - 1].text;
        const d12 = uthmaniWordDistance(userWords[i - 1], mergedQ);
        const l12 = Math.max(uthmaniCanonical(mergedQ).length, 1);
        const cost12 = d12 / Math.max(1, l12 * 0.45);
        if (dp[i - 1][j - 2] + cost12 < dp[i][j]) {
          dp[i][j] = dp[i - 1][j - 2] + cost12;
          back[i][j] = { pi: i - 1, pj: j - 2, type: 'split_u1q2' };
        }
      }
    }
  }

  let bestCost = INF;
  let bestJ = N;
  for (let j = 1; j <= N; j++) {
    if (dp[M][j] < bestCost) {
      bestCost = dp[M][j];
      bestJ = j;
    }
  }

  let ci = M;
  let cj = bestJ;
  let startQ = bestJ - 1;
  const qMatchedFlags = new Array<boolean>(N).fill(false);

  while (ci > 0 && back[ci][cj]) {
    const step = back[ci][cj]!;
    if (step.type === 'match' || step.type === 'merge_u2q1') {
      startQ = cj - 1;
      qMatchedFlags[cj - 1] = true;
    } else if (step.type === 'split_u1q2') {
      startQ = cj - 2;
      qMatchedFlags[cj - 1] = true;
      qMatchedFlags[cj - 2] = true;
    } else if (step.type === 'skip_q') {
      startQ = cj - 1;
    }
    ci = step.pi;
    cj = step.pj;
  }

  const endQ = bestJ - 1;
  if (endQ < startQ) return { confidence: 0, matchedText: '', qMatchedSlice: [] };

  const startRaw = qWords[startQ].rawIdx;
  const endRaw = qWords[endQ].rawIdx;
  const matchedText = raw.slice(startRaw, endRaw + 1).join(' ');
  const confidence = Math.max(0, 1 - bestCost / Math.max(M, 1));

  return {
    confidence,
    matchedText,
    qMatchedSlice: qMatchedFlags.slice(startQ, endQ + 1),
  };
}

// Client cache backed by server proxy (/api/quran/...)
const ayahClientCache = new Map<string, string>();
const surahClientCache = new Map<number, Array<{ numberInSurah: number; text: string }>>();

async function fetchAyahUthmani(surah: number, ayah: number): Promise<string> {
  const key = `${surah}:${ayah}`;
  if (ayahClientCache.has(key)) return ayahClientCache.get(key)!;
  if (surahClientCache.has(surah)) {
    const found = surahClientCache.get(surah)!.find((a) => a.numberInSurah === ayah);
    if (found) {
      ayahClientCache.set(key, found.text);
      return found.text;
    }
  }
  const res = await fetch(`/api/quran/ayah/${surah}/${ayah}`);
  if (!res.ok) throw new Error(`Ayah ${surah}:${ayah} not found`);
  const data = (await res.json()) as { text?: string };
  if (!data.text) throw new Error('Empty ayah response');
  ayahClientCache.set(key, data.text);
  return data.text;
}

async function fetchSurahUthmani(surah: number): Promise<Array<{ numberInSurah: number; text: string }>> {
  if (surahClientCache.has(surah)) return surahClientCache.get(surah)!;
  const res = await fetch(`/api/quran/surah/${surah}`);
  if (!res.ok) throw new Error(`Surah ${surah} not found`);
  const data = (await res.json()) as { ayahs?: Array<{ numberInSurah: number; text: string }> };
  if (!Array.isArray(data.ayahs)) throw new Error('Invalid surah response');
  surahClientCache.set(surah, data.ayahs);
  for (const a of data.ayahs) {
    ayahClientCache.set(`${surah}:${a.numberInSurah}`, a.text);
  }
  return data.ayahs;
}

export interface QuranResolution {
  verified: boolean;
  text: string;
  refLabel: string;
  qMatchedSlice?: boolean[];
  surah?: number;
  ayahStart?: number;
  ayahEnd?: number;
}

export async function resolveQuranPart(part: RawAiPart): Promise<QuranResolution> {
  const origClean = (part.orig || '').trim();
  const openP = part.open_punct || '';
  const closeP = part.close_punct || '';

  let innerOrig = origClean;
  if (openP && innerOrig.startsWith(openP)) innerOrig = innerOrig.slice(openP.length);
  if (closeP && innerOrig.endsWith(closeP)) innerOrig = innerOrig.slice(0, innerOrig.length - closeP.length);
  innerOrig = innerOrig.trim();

  const surah = Number(part.surah);
  const aStart = Number(part.ayah_start);
  const aEnd = Number(part.ayah_end || part.ayah_start);
  const userWords = innerOrig.split(/\s+/).filter((w) => uthmaniCanonical(w).length > 0);

  if (
    !surah ||
    surah < 1 ||
    surah > 114 ||
    !aStart ||
    aStart < 1 ||
    part.confidence === 'low' ||
    userWords.length === 0
  ) {
    return { verified: false, text: part.orig, refLabel: '' };
  }

  try {
    const count = Math.min(Math.max(aEnd - aStart + 1, 1), 15);
    const ayahs: string[] = [];
    for (let a = aStart; a < aStart + count; a++) {
      let txt = await fetchAyahUthmani(surah, a);
      if (a === aStart) {
        txt = stripLeadingBismillahIfNotQuoted(txt, surah, aStart, userWords);
      }
      ayahs.push(txt);
    }

    let align = alignUserQuoteToUthmani(innerOrig, ayahs.join(' '));
    let finalStart = aStart;
    let finalEnd = aStart + count - 1;

    if (align.confidence < 0.72) {
      const surahAyahs = await fetchSurahUthmani(surah);
      let bestScan: AlignmentResult & { startAyah: number; endAyah: number } = {
        confidence: 0,
        matchedText: '',
        qMatchedSlice: [],
        startAyah: aStart,
        endAyah: aStart,
      };
      for (let idx = 0; idx < surahAyahs.length; idx++) {
        const candAyah = surahAyahs[idx];
        const t1 = stripLeadingBismillahIfNotQuoted(candAyah.text, surah, candAyah.numberInSurah, userWords);
        const al1 = alignUserQuoteToUthmani(innerOrig, t1);
        if (al1.confidence > bestScan.confidence) {
          bestScan = { ...al1, startAyah: candAyah.numberInSurah, endAyah: candAyah.numberInSurah };
        }
        if (idx + 1 < surahAyahs.length) {
          const t2 = `${t1} ${surahAyahs[idx + 1].text}`;
          const al2 = alignUserQuoteToUthmani(innerOrig, t2);
          if (al2.confidence > bestScan.confidence + 0.03) {
            bestScan = { ...al2, startAyah: candAyah.numberInSurah, endAyah: surahAyahs[idx + 1].numberInSurah };
          }
        }
      }
      if (bestScan.confidence >= 0.78) {
        align = bestScan;
        finalStart = bestScan.startAyah;
        finalEnd = bestScan.endAyah;
      }
    }

    if (align.confidence >= 0.72 && align.matchedText) {
      const surahName = SURAH_NAMES_AR[surah] || `${surah}`;
      const refRange = finalEnd > finalStart ? `${finalStart}-${finalEnd}` : `${finalStart}`;
      const refLabel = part.has_ref_already ? '' : `[${surahName}: ${refRange}]`;
      const leadingSpace = (part.orig.match(/^\s*/) || [''])[0];
      const trailingSpace = (part.orig.match(/\s*$/) || [''])[0];
      const finalText = `${leadingSpace}${openP}${align.matchedText}${closeP}${trailingSpace}`;

      return {
        verified: true,
        text: finalText,
        qMatchedSlice: align.qMatchedSlice,
        refLabel,
        surah,
        ayahStart: finalStart,
        ayahEnd: finalEnd,
      };
    }
  } catch {
    // Fall through to unverified fallback per Rule 3
  }

  return { verified: false, text: part.orig, refLabel: '' };
}

/** Rule 8: LCS word-by-word integrity checker */
export function computeWordDiffForPart(part: Omit<ProcessedPart, 'diff'>): PartDiff {
  if (part.kind === 'quran' && part.quranVerified) {
    const outTokens = tokenizeTextPreserving(part.text);
    const flaggedWordIndices = new Set<number>();
    if (Array.isArray(part.qMatchedSlice)) {
      let qIdx = 0;
      outTokens.forEach((tok, tIdx) => {
        if (/^\s+$/.test(tok) || RE_ONLY_PUNCT.test(tok) || RE_STANDALONE_WAQF.test(tok)) return;
        if (!uthmaniCanonical(tok)) return;
        if (qIdx < part.qMatchedSlice!.length && part.qMatchedSlice![qIdx] === false) {
          flaggedWordIndices.add(tIdx);
        }
        qIdx++;
      });
    }
    return {
      tokens: outTokens.map((tok, idx) => ({
        raw: tok,
        changed: flaggedWordIndices.has(idx),
        expectedOrig: flaggedWordIndices.has(idx) ? part.orig : null,
      })),
      deletions: [],
    };
  }

  const origInfo = extractComparableWords(part.orig);
  const outInfo = extractComparableWords(part.text);

  const oWords = origInfo.words.filter((w) => !w.exempt);
  const aWords = outInfo.words.filter((w) => !w.exempt);

  const n = oWords.length;
  const m = aWords.length;

  const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (oWords[i - 1].clean === aWords[j - 1].clean) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  const matchedOrig = new Array<boolean>(n).fill(false);
  const matchedOut = new Array<boolean>(m).fill(false);

  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (oWords[i - 1].clean === aWords[j - 1].clean) {
      matchedOrig[i - 1] = true;
      matchedOut[j - 1] = true;
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }

  const changedOutTokenSet = new Map<number, string>();
  for (let k = 0; k < m; k++) {
    if (!matchedOut[k]) {
      const approxOrig = Math.min(n - 1, Math.max(0, Math.round((k / Math.max(m, 1)) * n)));
      let hint = '';
      for (let off = 0; off < n; off++) {
        if (approxOrig + off < n && !matchedOrig[approxOrig + off]) {
          hint = oWords[approxOrig + off].raw;
          break;
        }
        if (approxOrig - off >= 0 && !matchedOrig[approxOrig - off]) {
          hint = oWords[approxOrig - off].raw;
          break;
        }
      }
      changedOutTokenSet.set(aWords[k].rawIdx, hint || '(اضافی لفظ)');
    }
  }

  const unmatchedOrigWords = oWords.filter((_, idx) => !matchedOrig[idx]);
  const unmatchedOutCount = m - matchedOut.filter(Boolean).length;
  const deletions =
    unmatchedOrigWords.length > unmatchedOutCount
      ? unmatchedOrigWords.slice(unmatchedOutCount).map((w) => w.raw)
      : [];

  const tokens: DiffToken[] = outInfo.rawTokens.map((tok, idx) => ({
    raw: tok,
    changed: changedOutTokenSet.has(idx),
    expectedOrig: changedOutTokenSet.get(idx) || null,
  }));

  return { tokens, deletions };
}

/** Rule 6 (OCR): Merge extracted screenshot lines with exact boundary deduplication */
export function trimBoundaryBlankLines(lines: string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start] === '') start++;
  while (end > start && lines[end - 1] === '') end--;
  return lines.slice(start, end);
}

export function mergeExtractedScreenshotLines(
  texts: string[]
): { combinedText: string; overlapCounts: number[] } {
  let combinedLines: string[] = [];
  const overlapCounts: number[] = [];

  for (const text of texts) {
    if (!text.trim()) {
      overlapCounts.push(0);
      continue;
    }
    const curLines = trimBoundaryBlankLines(text.replace(/\r\n/g, '\n').split('\n'));
    if (combinedLines.length === 0) {
      combinedLines = [...curLines];
      overlapCounts.push(0);
      continue;
    }

    const maxK = Math.min(combinedLines.length, curLines.length);
    let matchedK = 0;
    for (let k = maxK; k >= 1; k--) {
      let allExact = true;
      let hasNonEmpty = false;
      for (let i = 0; i < k; i++) {
        const prevLine = combinedLines[combinedLines.length - k + i];
        const nextLine = curLines[i];
        if (prevLine !== nextLine) {
          allExact = false;
          break;
        }
        if (nextLine.trim().length > 0) hasNonEmpty = true;
      }
      if (allExact && hasNonEmpty) {
        matchedK = k;
        break;
      }
    }

    overlapCounts.push(matchedK);
    const rest = curLines.slice(matchedK);
    if (rest.length > 0) {
      combinedLines.push(...rest);
    }
  }

  return {
    combinedText: combinedLines.join('\n'),
    overlapCounts,
  };
}
