import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Languages,
  Loader2,
  Settings2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import ScreenshotPanel from './components/ScreenshotPanel';
import LightboxModal from './components/LightboxModal';
import AppearanceModal from './components/AppearanceModal';
import PreviewPanel from './components/PreviewPanel';
import {
  DEFAULT_APPEARANCE,
  SAMPLE_TEXT,
  computeWordDiffForPart,
  enforceFarsiLetters,
  preserveTypedHarakat,
  resolveQuranPart,
  stripForGeneralCompare,
  tokenizeTextPreserving,
} from './lib/linguistics';
import { copyFormattedForWord, copyPlain, downloadWordDocument } from './lib/exportWord';
import type {
  AppearanceSettings,
  LangCode,
  PartKind,
  ProcessedBlock,
  ProcessedPart,
  RawAiPart,
  ResultDocument,
  TranslateLang,
  UploadedImageItem,
} from './lib/types';

const STORAGE_KEY = 'refiner_language_appearance_v1';

function loadAppearance(): AppearanceSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<AppearanceSettings>;
    return {
      ar: { ...DEFAULT_APPEARANCE.ar, ...(parsed.ar || {}) },
      ur: { ...DEFAULT_APPEARANCE.ur, ...(parsed.ur || {}) },
      fa: { ...DEFAULT_APPEARANCE.fa, ...(parsed.fa || {}) },
    };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

function rebuildJsonExport(blocks: ProcessedBlock[]): Record<string, unknown> {
  return {
    blocks: blocks
      .filter((b) => !b.empty)
      .map((b) => ({
        parts: b.parts.map((p) => ({
          lang: p.lang,
          kind: p.kind,
          orig: p.orig,
          text: p.text,
          ...(p.kind === 'quran'
            ? {
                quranVerified: p.quranVerified,
                surah: p.surah,
                ayah_start: p.ayahStart,
                ayah_end: p.ayahEnd,
                reference: p.refLabel || '',
              }
            : {}),
        })),
      })),
  };
}

export default function App() {
  const [styles, setStyles] = useState<AppearanceSettings>(loadAppearance);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const [images, setImages] = useState<UploadedImageItem[]>([]);
  const [zoomTarget, setZoomTarget] = useState<{ img: UploadedImageItem; index: number } | null>(null);

  const [inputText, setInputText] = useState('');
  const [translateTarget, setTranslateTarget] = useState<TranslateLang>('ur');

  const [processing, setProcessing] = useState(false);
  const [progressText, setProgressText] = useState('');
  const [progressDetail, setProgressDetail] = useState('');
  const [result, setResult] = useState<ResultDocument | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const saveAppearance = (next: AppearanceSettings) => {
    setStyles(next);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
    notify('فونٹ، سائز اور رنگ محفوظ ہو گئے۔');
  };

  const inputStats = useMemo(() => {
    const trimmed = inputText.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    return { words, chars: inputText.length };
  }, [inputText]);

  const unclearPositions = useMemo(() => {
    const positions: number[] = [];
    let idx = inputText.indexOf('[غیر واضح]');
    while (idx !== -1) {
      positions.push(idx);
      idx = inputText.indexOf('[غیر واضح]', idx + 10);
    }
    return positions;
  }, [inputText]);

  const jumpToUnclear = (pos: number) => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(pos, pos + '[غیر واضح]'.length);
    const beforeLines = inputText.slice(0, pos).split('\n').length;
    const totalLines = inputText.split('\n').length || 1;
    el.scrollTop = Math.max(0, (beforeLines / totalLines) * el.scrollHeight - 80);
  };

  const handleRefine = async () => {
    if (!inputText.trim()) {
      notify('براہ کرم پہلے متن درج کریں۔');
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProcessing(true);
    setErrorBanner(null);
    setProgressText('متن کو حصوں میں تقسیم کیا جا رہا ہے...');
    setProgressDetail('');

    try {
      const allLines = inputText.split(/\r?\n/);
      const nonEmpty: Array<{ idx: number; line: string }> = [];
      allLines.forEach((line, idx) => {
        if (line.trim().length > 0) nonEmpty.push({ idx, line });
      });

      const batches: Array<Array<{ idx: number; line: string }>> = [];
      let cur: Array<{ idx: number; line: string }> = [];
      let curChars = 0;
      for (const item of nonEmpty) {
        if (cur.length >= 6 || (cur.length > 0 && curChars + item.line.length > 1800)) {
          batches.push(cur);
          cur = [];
          curChars = 0;
        }
        cur.push(item);
        curChars += item.line.length;
      }
      if (cur.length > 0) batches.push(cur);

      const aiBlockByLineIdx = new Map<number, RawAiPart[]>();

      for (let b = 0; b < batches.length; b++) {
        setProgressText('زبانوں کی شناخت اور اعراب لگائے جا رہے ہیں...');
        setProgressDetail(`بیچ ${b + 1} از ${batches.length}`);

        const res = await fetch('/api/refine', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: ctrl.signal,
          body: JSON.stringify({ lines: batches[b] }),
        });

        const rawBody = await res.text();
        let data: {
          blocks?: Array<{ lineIndex: number; parts: RawAiPart[] }>;
          error?: string;
        } = {};
        try {
          data = JSON.parse(rawBody) as {
            blocks?: Array<{ lineIndex: number; parts: RawAiPart[] }>;
            error?: string;
          };
        } catch {
          if (res.status === 504) {
            throw new Error('سرور کا وقت ختم ہو گیا۔ براہ کرم متن کو چھوٹے حصوں میں چلائیں۔');
          }
          if (res.status === 404) {
            throw new Error('API روٹ دستیاب نہیں۔ ڈپلائمنٹ کنفیگریشن چیک کریں۔');
          }
          throw new Error(`سرور سے غیر متوقع جواب موصول ہوا (${res.status})۔`);
        }

        if (!res.ok) {
          throw new Error(data.error || `سرور خرابی (${res.status})`);
        }

        const respBlocks = Array.isArray(data.blocks) ? data.blocks : [];
        batches[b].forEach((item, pos) => {
          const matched = respBlocks.find((rb) => rb.lineIndex === item.idx) || respBlocks[pos];
          if (matched && Array.isArray(matched.parts) && matched.parts.length > 0) {
            aiBlockByLineIdx.set(item.idx, matched.parts);
          } else {
            aiBlockByLineIdx.set(item.idx, [
              { lang: 'ur', kind: 'text', orig: item.line, text: item.line },
            ]);
          }
        });
      }

      setProgressText('قرآنی آیات کی تصدیق api.alquran.cloud سے کی جا رہی ہے...');
      setProgressDetail('');

      const finalBlocks: ProcessedBlock[] = [];
      for (let idx = 0; idx < allLines.length; idx++) {
        const origLine = allLines[idx];
        if (!origLine.trim()) {
          finalBlocks.push({ empty: true, origLine: '', lineCoverageMismatch: false, parts: [] });
          continue;
        }

        const rawParts = aiBlockByLineIdx.get(idx) || [];
        const processedParts: ProcessedPart[] = [];

        for (const p of rawParts) {
          const lang: LangCode = p.lang === 'ar' || p.lang === 'ur' || p.lang === 'fa' ? p.lang : 'ur';
          const kind: PartKind =
            p.kind === 'quran' || p.kind === 'hadith_dua' || p.kind === 'text' ? p.kind : 'text';
          const orig = typeof p.orig === 'string' ? p.orig : '';

          if (kind === 'quran') {
            const qRes = await resolveQuranPart({ ...p, lang: 'ar', kind: 'quran', orig });
            const basePart: Omit<ProcessedPart, 'diff'> = {
              lang: 'ar',
              kind: 'quran',
              orig,
              text: qRes.text,
              quranVerified: qRes.verified,
              refLabel: qRes.refLabel,
              qMatchedSlice: qRes.qMatchedSlice,
              surah: qRes.surah ?? p.surah ?? null,
              ayahStart: qRes.ayahStart ?? p.ayah_start ?? null,
              ayahEnd: qRes.ayahEnd ?? p.ayah_end ?? null,
            };
            processedParts.push({ ...basePart, diff: computeWordDiffForPart(basePart) });
          } else {
            let outText = typeof p.text === 'string' ? p.text : orig;
            if (lang === 'ar') {
              outText = preserveTypedHarakat(orig, outText);
            } else if (lang === 'fa') {
              outText = enforceFarsiLetters(outText);
            }
            const basePart: Omit<ProcessedPart, 'diff'> = {
              lang,
              kind,
              orig,
              text: outText,
            };
            processedParts.push({ ...basePart, diff: computeWordDiffForPart(basePart) });
          }
        }

        const joinedOrig = processedParts.map((pp) => pp.orig).join('');
        const cleanFull = stripForGeneralCompare(origLine);
        const cleanJoined = stripForGeneralCompare(joinedOrig);

        finalBlocks.push({
          empty: false,
          origLine,
          lineCoverageMismatch: Boolean(cleanFull && cleanFull !== cleanJoined),
          parts: processedParts,
        });
      }

      setResult({
        mode: 'refine',
        blocks: finalBlocks,
        jsonExport: rebuildJsonExport(finalBlocks),
      });
      notify('متن سنوارنے اور تصدیق کا عمل مکمل ہو گیا۔');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        notify('عمل منسوخ کر دیا گیا۔');
      } else {
        setErrorBanner((err as Error).message || 'متن سنوارنے میں خرابی پیش آئی۔');
      }
    } finally {
      setProcessing(false);
      setProgressText('');
      setProgressDetail('');
      abortRef.current = null;
    }
  };

  const handleTranslate = async () => {
    if (!inputText.trim()) {
      notify('براہ کرم پہلے متن درج کریں۔');
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setProcessing(true);
    setErrorBanner(null);
    setProgressText('ترجمہ تیار کیا جا رہا ہے...');
    setProgressDetail('');

    try {
      const res = await fetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: ctrl.signal,
        body: JSON.stringify({ text: inputText, targetLang: translateTarget }),
      });

      const rawBody = await res.text();
      let data: { translatedText?: string; error?: string } = {};
      try {
        data = JSON.parse(rawBody) as { translatedText?: string; error?: string };
      } catch {
        if (res.status === 504) {
          throw new Error('ترجمے میں زیادہ وقت لگا۔ براہ کرم متن کو چھوٹے حصوں میں ترجمہ کریں۔');
        }
        throw new Error(`سرور سے غیر متوقع جواب موصول ہوا (${res.status})۔`);
      }
      if (!res.ok || !data.translatedText?.trim()) {
        throw new Error(data.error || 'ترجمہ حاصل نہ ہو سکا۔');
      }

      const translated = data.translatedText;
      const styleLang: LangCode =
        translateTarget === 'ar' || translateTarget === 'ur' || translateTarget === 'fa'
          ? translateTarget
          : 'ur';

      const blocks: ProcessedBlock[] = translated.split(/\r?\n/).map((line) => {
        if (!line.trim()) {
          return { empty: true, origLine: '', lineCoverageMismatch: false, parts: [] };
        }
        return {
          empty: false,
          origLine: line,
          lineCoverageMismatch: false,
          parts: [
            {
              lang: styleLang,
              kind: 'text',
              orig: line,
              text: line,
              diff: {
                tokens: tokenizeTextPreserving(line).map((raw) => ({
                  raw,
                  changed: false,
                  expectedOrig: null,
                })),
                deletions: [],
              },
            },
          ],
        };
      });

      setResult({
        mode: 'translate',
        targetLang: translateTarget,
        blocks,
        jsonExport: { mode: 'translation', targetLang: translateTarget, translatedText: translated },
      });
      notify('ترجمہ مکمل ہو گیا۔');
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        notify('ترجمہ منسوخ کر دیا گیا۔');
      } else {
        setErrorBanner((err as Error).message || 'ترجمہ میں خرابی پیش آئی۔');
      }
    } finally {
      setProcessing(false);
      setProgressText('');
      setProgressDetail('');
      abortRef.current = null;
    }
  };

  const handleEditToken = (blockIdx: number, partIdx: number, tokenIdx: number, nextRaw: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      const blocks = prev.blocks.map((block, bIdx) => {
        if (bIdx !== blockIdx) return block;
        const parts = block.parts.map((part, pIdx) => {
          if (pIdx !== partIdx) return part;
          const tokens = part.diff.tokens.map((t, tIdx) => (tIdx === tokenIdx ? { ...t, raw: nextRaw } : t));
          const updatedText = tokens.map((t) => t.raw).join('');
          const basePart: Omit<ProcessedPart, 'diff'> = { ...part, text: updatedText };
          return { ...basePart, diff: computeWordDiffForPart(basePart) };
        });
        return { ...block, parts };
      });
      return { ...prev, blocks, jsonExport: rebuildJsonExport(blocks) };
    });
    notify('لفظ اپڈیٹ کر دیا گیا۔');
  };

  const handleRestoreDeletedWord = (blockIdx: number, partIdx: number, word: string) => {
    setResult((prev) => {
      if (!prev) return prev;
      const blocks = prev.blocks.map((block, bIdx) => {
        if (bIdx !== blockIdx) return block;
        const parts = block.parts.map((part, pIdx) => {
          if (pIdx !== partIdx) return part;
          const updatedText = `${part.text} ${word}`.trim();
          const basePart: Omit<ProcessedPart, 'diff'> = { ...part, text: updatedText };
          return { ...basePart, diff: computeWordDiffForPart(basePart) };
        });
        return { ...block, parts };
      });
      return { ...prev, blocks, jsonExport: rebuildJsonExport(blocks) };
    });
    notify(`"${word}" واپس شامل کر دیا گیا۔`);
  };

  const handleCopyWord = async () => {
    if (!result) return;
    await copyFormattedForWord(result, styles);
    notify('ورڈ فارمیٹنگ (فونٹ، سائز اور رنگ) کے ساتھ کاپی ہو گیا۔');
  };

  const handleCopyPlain = async () => {
    if (!result) return;
    await copyPlain(result);
    notify('سادہ متن کاپی ہو گیا۔');
  };

  const handleDownloadDoc = () => {
    if (!result) return;
    downloadWordDocument(result, styles);
    notify('ورڈ فائل (.doc) ڈاؤن لوڈ ہو گئی۔');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#f6f7f9] text-slate-900">
      {/* Clean 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-5 h-15 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <div className="flex items-center gap-2.5 shrink-0 whitespace-nowrap">
            <div className="w-8 h-8 rounded-lg bg-teal-700 text-white grid place-items-center text-xs font-bold tracking-wide font-display">
              RL
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900 font-display whitespace-nowrap">
              Refiner Language
            </span>
          </div>

          {/* Zone 2: Unboxed Language Key & Sample Control */}
          <nav className="hidden md:flex items-center gap-6 text-xs text-slate-600">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="w-2.5 h-2.5 rounded-sm border border-black/10"
                style={{ backgroundColor: styles.ar.color }}
                aria-hidden="true"
              />
              عربی
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="w-2.5 h-2.5 rounded-sm border border-black/10"
                style={{ backgroundColor: styles.ur.color }}
                aria-hidden="true"
              />
              اردو
            </span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <span
                className="w-2.5 h-2.5 rounded-sm border border-black/10"
                style={{ backgroundColor: styles.fa.color }}
                aria-hidden="true"
              />
              فارسی
            </span>
            <button
              type="button"
              onClick={() => {
                setInputText(SAMPLE_TEXT);
                notify('نمونہ متن لوڈ ہو گیا۔');
              }}
              className="text-slate-700 font-medium hover:text-teal-700 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              نمونہ متن
            </button>
          </nav>

          {/* Zone 3: Single Primary Action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Settings2 className="w-3.5 h-3.5" />
              ترتیبات
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-5 py-5 flex flex-col gap-5">
        {errorBanner && (
          <div
            role="alert"
            className="px-4 py-3 rounded-xl border border-red-200 bg-red-50 text-red-900 text-sm flex items-center justify-between gap-3"
          >
            <span>{errorBanner}</span>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="text-xs font-semibold text-red-700 hover:underline shrink-0 cursor-pointer"
            >
              بند کریں
            </button>
          </div>
        )}

        {/* Screenshot to Text Panel */}
        <ScreenshotPanel
          images={images}
          onChangeImages={setImages}
          onSyncText={(text) => setInputText(text)}
          onOpenZoom={(img, index) => setZoomTarget({ img, index })}
          onNotify={notify}
        />

        {/* Split-Pane Refinement Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
          {/* Input Panel */}
          <section className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden">
            <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                اصل متن
              </h2>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setInputText(SAMPLE_TEXT);
                    notify('نمونہ متن لوڈ ہو گیا۔');
                  }}
                  className="md:hidden px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  نمونہ
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const txt = await navigator.clipboard.readText();
                      if (txt) setInputText(txt);
                    } catch {
                      notify('براؤزر نے کلپ بورڈ تک رسائی روک دی؛ Ctrl+V استعمال کریں۔');
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                >
                  <ClipboardPaste className="w-3.5 h-3.5" />
                  پیسٹ
                </button>
                <button
                  type="button"
                  disabled={!inputText}
                  onClick={() => setInputText('')}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-medium hover:bg-red-50 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  صاف کریں
                </button>
              </div>
            </div>

            {/* Jump bar for [غیر واضح] tags */}
            {unclearPositions.length > 0 && (
              <div className="px-4 py-2 bg-amber-50 border-b border-amber-200 flex flex-wrap items-center gap-2 text-xs text-amber-900">
                <span className="font-semibold">
                  متن میں {unclearPositions.length} غیر واضح مقامات ہیں:
                </span>
                {unclearPositions.map((pos, n) => (
                  <button
                    key={pos}
                    type="button"
                    onClick={() => jumpToUnclear(pos)}
                    className="px-2 py-0.5 rounded bg-yellow-300 border border-amber-600 text-amber-950 font-semibold hover:bg-yellow-200 cursor-pointer"
                  >
                    غیر واضح #{n + 1}
                  </button>
                ))}
              </div>
            )}

            <textarea
              ref={inputRef}
              dir="rtl"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="یہاں عربی، اردو اور فارسی کا ملا جلا متن، قرآنی آیات، احادیث یا دعائیں درج کریں — یا اوپر اسکرین شاٹ سے 'متن نکالیں' استعمال کریں..."
              className="w-full min-h-[420px] p-5 text-right text-[18px] leading-[2.1] text-slate-900 bg-white outline-none resize-y placeholder:text-slate-400 placeholder:text-sm"
            />

            <div className="px-4 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {inputStats.words} الفاظ · {inputStats.chars} حروف
              </span>

              <div className="flex flex-wrap items-center gap-2">
                {processing && (
                  <button
                    type="button"
                    onClick={() => abortRef.current?.abort()}
                    className="px-3 py-2 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 whitespace-nowrap cursor-pointer"
                  >
                    منسوخ کریں
                  </button>
                )}

                <button
                  type="button"
                  disabled={processing}
                  onClick={() => void handleRefine()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                >
                  {processing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  متن سنواریں
                </button>

                <div className="inline-flex items-center gap-1.5">
                  <select
                    value={translateTarget}
                    onChange={(e) => setTranslateTarget(e.target.value as TranslateLang)}
                    aria-label="ترجمے کی زبان"
                    className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-blue-600"
                  >
                    <option value="ur">اردو ترجمہ</option>
                    <option value="ar">عربی ترجمہ</option>
                    <option value="fa">فارسی ترجمہ</option>
                    <option value="en">انگریزی ترجمہ</option>
                  </select>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void handleTranslate()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-700 text-white text-xs font-semibold hover:bg-blue-800 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  >
                    <Languages className="w-3.5 h-3.5" />
                    ترجمہ کریں
                  </button>
                </div>
              </div>
            </div>
          </section>

          {/* Output Panel */}
          <PreviewPanel
            result={result}
            styles={styles}
            processing={processing}
            progressText={progressText}
            progressDetail={progressDetail}
            onCopyWord={() => void handleCopyWord()}
            onCopyPlain={() => void handleCopyPlain()}
            onDownloadDoc={handleDownloadDoc}
            onEditToken={handleEditToken}
            onRestoreDeletedWord={handleRestoreDeletedWord}
          />
        </div>
      </main>

      {/* Quiet Footer Disclaimer */}
      <footer className="max-w-[1440px] mx-auto w-full px-5 pb-6 pt-2 text-center text-xs text-slate-500">
        <strong className="text-slate-700">Refiner Language</strong> · عربی پر پورے اعراب AI سے لگوانے میں غلطی ہو سکتی ہے، خاص طور پر لفظ کے آخری حرف پر۔ اسی لیے قرآنی متن مصدقہ مصدر (api.alquran.cloud) سے لیا جاتا ہے، اور حدیث و دعا کو کسی مستند کتاب سے ضرور ملا لیں۔
      </footer>

      {/* Modals */}
      <AppearanceModal
        open={settingsOpen}
        value={styles}
        onSave={saveAppearance}
        onClose={() => setSettingsOpen(false)}
      />

      <LightboxModal
        image={zoomTarget?.img || null}
        index={zoomTarget?.index ?? 0}
        onClose={() => setZoomTarget(null)}
      />

      {/* Toast */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-50 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
