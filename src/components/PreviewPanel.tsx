import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Braces,
  Check,
  Copy,
  Download,
  FileText,
  Loader2,
  X,
} from 'lucide-react';
import type { AppearanceSettings, ResultDocument } from '../lib/types';

interface PreviewPanelProps {
  result: ResultDocument | null;
  styles: AppearanceSettings;
  processing: boolean;
  progressText: string;
  progressDetail: string;
  onCopyWord: () => void;
  onCopyPlain: () => void;
  onDownloadDoc: () => void;
  onEditToken: (blockIdx: number, partIdx: number, tokenIdx: number, nextRaw: string) => void;
  onRestoreDeletedWord: (blockIdx: number, partIdx: number, word: string) => void;
}

interface PopoverState {
  blockIdx: number;
  partIdx: number;
  tokenIdx: number;
  found: string;
  expected: string;
  top: number;
  left: number;
}

export default function PreviewPanel({
  result,
  styles,
  processing,
  progressText,
  progressDetail,
  onCopyWord,
  onCopyPlain,
  onDownloadDoc,
  onEditToken,
  onRestoreDeletedWord,
}: PreviewPanelProps) {
  const [showJson, setShowJson] = useState(false);
  const [showDiffList, setShowDiffList] = useState(false);
  const [popover, setPopover] = useState<PopoverState | null>(null);
  const [popoverDraft, setPopoverDraft] = useState('');

  useEffect(() => {
    const close = () => setPopover(null);
    window.addEventListener('scroll', close, true);
    return () => window.removeEventListener('scroll', close, true);
  }, []);

  const stats = {
    ar: 0,
    ur: 0,
    fa: 0,
    quranOk: 0,
    quranWarn: 0,
    hadith: 0,
    changedWords: 0,
    lineMismatches: 0,
  };

  const diffEntries: Array<{
    blockIdx: number;
    partIdx: number;
    found: string;
    expected: string;
  }> = [];

  if (result && result.mode === 'refine') {
    result.blocks.forEach((block, bIdx) => {
      if (block.empty) return;
      if (block.lineCoverageMismatch) stats.lineMismatches++;
      block.parts.forEach((part, pIdx) => {
        stats[part.lang] = (stats[part.lang] || 0) + 1;
        if (part.kind === 'quran') {
          if (part.quranVerified) stats.quranOk++;
          else stats.quranWarn++;
        }
        if (part.kind === 'hadith_dua') stats.hadith++;
        part.diff.tokens.forEach((tok) => {
          if (tok.changed) {
            stats.changedWords++;
            diffEntries.push({
              blockIdx: bIdx,
              partIdx: pIdx,
              found: tok.raw,
              expected: tok.expectedOrig || '',
            });
          }
        });
        part.diff.deletions.forEach((del) => {
          stats.changedWords++;
          diffEntries.push({
            blockIdx: bIdx,
            partIdx: pIdx,
            found: '(حذف شدہ)',
            expected: del,
          });
        });
      });
    });
  }

  const openPopover = (
    e: React.MouseEvent<HTMLElement>,
    blockIdx: number,
    partIdx: number,
    tokenIdx: number,
    found: string,
    expected: string
  ) => {
    e.stopPropagation();
    const rect = e.currentTarget.getBoundingClientRect();
    setPopover({
      blockIdx,
      partIdx,
      tokenIdx,
      found,
      expected,
      top: Math.min(window.innerHeight - 190, rect.bottom + 8),
      left: Math.max(12, Math.min(window.innerWidth - 300, rect.left)),
    });
    setPopoverDraft(found);
  };

  const scrollToPart = (bIdx: number, pIdx: number) => {
    const el = document.querySelector(`[data-part-id="${bIdx}-${pIdx}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const renderUnclearInline = (text: string) => {
    const chunks = text.split('[غیر واضح]');
    return chunks.map((chunk, i) => (
      <span key={i}>
        {chunk}
        {i < chunks.length - 1 && (
          <mark className="px-1.5 py-0 mx-0.5 rounded bg-yellow-300 text-amber-950 border border-amber-600 font-semibold text-sm">
            [غیر واضح]
          </mark>
        )}
      </span>
    ));
  };

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl flex flex-col overflow-hidden"
      onClick={() => popover && setPopover(null)}
    >
      {/* Toolbar */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
          نتیجہ اور تصدیق
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={!result}
            onClick={onCopyWord}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
            ورڈ کے لیے کاپی
          </button>
          <button
            type="button"
            disabled={!result}
            onClick={onCopyPlain}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            سادہ کاپی
          </button>
          <button
            type="button"
            disabled={!result}
            onClick={onDownloadDoc}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            ڈاؤن لوڈ .doc
          </button>
          <button
            type="button"
            disabled={!result}
            onClick={() => setShowJson((s) => !s)}
            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-mono whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
              showJson
                ? 'border-slate-900 bg-slate-900 text-white'
                : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <Braces className="w-3.5 h-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Progress */}
      {processing && (
        <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-200 flex items-center justify-between gap-2 text-xs text-teal-900">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
            <span className="font-semibold">{progressText}</span>
          </div>
          {progressDetail && (
            <span className="text-teal-700 tabular-nums">{progressDetail}</span>
          )}
        </div>
      )}

      {/* Unboxed Verification Metadata Line (Zero-Pill discipline) */}
      {result && result.mode === 'refine' && (
        <div className="px-4 py-2.5 border-b border-slate-200 bg-white flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-slate-600 tabular-nums">
            <span>عربی: {stats.ar}</span>
            <span aria-hidden="true">·</span>
            <span>اردو: {stats.ur}</span>
            <span aria-hidden="true">·</span>
            <span>فارسی: {stats.fa}</span>
            {stats.quranOk > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-emerald-700 font-semibold">
                  مصدقہ قرآنی آیات: {stats.quranOk}
                </span>
              </>
            )}
            {stats.quranWarn > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-800 font-semibold">
                  تصدیق طلب آیات: {stats.quranWarn}
                </span>
              </>
            )}
            {stats.hadith > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-amber-800 font-medium">
                  احادیث/دعائیں: {stats.hadith}
                </span>
              </>
            )}
          </div>

          {stats.changedWords === 0 && stats.lineMismatches === 0 ? (
            <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
              <Check className="w-3.5 h-3.5" />
              تمام الفاظ درست (0 تبدیلی)
            </span>
          ) : (
            <button
              type="button"
              onClick={() => setShowDiffList((s) => !s)}
              className="inline-flex items-center gap-1 text-red-700 font-semibold hover:underline cursor-pointer tabular-nums"
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              تبدیل/حذف شدہ الفاظ: {stats.changedWords}
              {stats.lineMismatches > 0 ? ` · سطر فرق: ${stats.lineMismatches}` : ''}
            </button>
          )}
        </div>
      )}

      {result && result.mode === 'translate' && (
        <div className="px-4 py-2 border-b border-slate-200 bg-white text-xs text-slate-600 flex items-center gap-2">
          <Check className="w-3.5 h-3.5 text-emerald-700" />
          <span className="font-semibold text-slate-800">
            مترجم متن ({(result.targetLang || 'ur').toUpperCase()})
          </span>
        </div>
      )}

      {/* Preview Body */}
      <div className="p-5 min-h-[420px] max-h-[680px] overflow-y-auto bg-white">
        {!result ? (
          <div className="h-full min-h-[340px] flex flex-col items-center justify-center text-center px-6 text-slate-500">
            <p className="text-sm font-medium text-slate-700">
              متن درج کر کے <strong className="text-teal-800">متن سنواریں</strong> یا{' '}
              <strong className="text-blue-700">ترجمہ کریں</strong> دبائیں
            </p>
            <p className="text-xs text-slate-500 mt-2 max-w-md leading-6">
              عربی پر مکمل اعراب، قرآنی آیات <span className="font-mono">api.alquran.cloud</span> (عثمانی رسم الخط) سے، اردو پر صرف ضروری اعراب، اور فارسی پر اضافت زیر کے ساتھ حروف کی حفاظت کی جائے گی۔
            </p>
          </div>
        ) : result.mode === 'translate' ? (
          <div
            dir={result.targetLang === 'en' ? 'ltr' : 'rtl'}
            className={result.targetLang === 'en' ? 'text-left' : 'text-right'}
          >
            {result.blocks.map((block, bIdx) => {
              if (block.empty) return <div key={bIdx} className="h-4" />;
              const isEn = result.targetLang === 'en';
              const langKey = result.targetLang && result.targetLang !== 'en' ? result.targetLang : 'ur';
              const st = styles[langKey];
              return (
                <p
                  key={bIdx}
                  className="mb-3 leading-9"
                  style={
                    isEn
                      ? {
                          fontFamily: "'Plus Jakarta Sans', system-ui, sans-serif",
                          fontSize: '12.5pt',
                          color: '#0f172a',
                        }
                      : {
                          fontFamily: st.font,
                          fontSize: `${st.size}pt`,
                          color: st.color,
                        }
                  }
                >
                  {block.parts.map((p, pIdx) => (
                    <span key={pIdx}>{renderUnclearInline(p.text)}</span>
                  ))}
                </p>
              );
            })}
          </div>
        ) : (
          <div dir="rtl" className="text-right">
            {result.blocks.map((block, bIdx) => {
              if (block.empty) return <div key={bIdx} className="h-3.5" />;

              return (
                <p key={bIdx} className="mb-3.5 leading-[2.2] rounded">
                  {block.parts.map((part, pIdx) => {
                    const st = styles[part.lang];
                    const langLabel = part.lang === 'ar' ? 'عربی' : part.lang === 'fa' ? 'فارسی' : 'اردو';
                    const kindLabel =
                      part.kind === 'quran' ? 'قرآن' : part.kind === 'hadith_dua' ? 'حدیث/دعا' : 'متن';

                    return (
                      <span key={pIdx} data-part-id={`${bIdx}-${pIdx}`}>
                        <span
                          dir="rtl"
                          lang={part.lang}
                          title={`${langLabel} · ${kindLabel}`}
                          data-hadith-note={part.kind === 'hadith_dua' ? 'اعراب کی تصدیق کریں' : undefined}
                          className={part.kind === 'hadith_dua' ? 'hadith-dua-seg' : undefined}
                          style={{
                            fontFamily: st.font,
                            fontSize: `${st.size}pt`,
                            color: st.color,
                            unicodeBidi: 'isolate',
                          }}
                        >
                          {part.diff.tokens.map((tok, tIdx) => {
                            if (tok.raw === '[غیر واضح]') {
                              return (
                                <mark
                                  key={tIdx}
                                  className="px-1.5 py-0 mx-0.5 rounded bg-yellow-300 text-amber-950 border border-amber-600 font-semibold text-sm"
                                >
                                  [غیر واضح]
                                </mark>
                              );
                            }
                            if (!tok.changed) return <span key={tIdx}>{tok.raw}</span>;
                            return (
                              <span
                                key={tIdx}
                                className="word-changed"
                                title={`تبدیل شدہ لفظ — اصل: ${tok.expectedOrig || ''} (کلک کریں)`}
                                onClick={(e) =>
                                  openPopover(e, bIdx, pIdx, tIdx, tok.raw, tok.expectedOrig || '')
                                }
                              >
                                {tok.raw}
                              </span>
                            );
                          })}
                          {part.diff.deletions.map((delWord, dIdx) => (
                            <button
                              key={`del-${dIdx}`}
                              type="button"
                              onClick={() => onRestoreDeletedWord(bIdx, pIdx, delWord)}
                              title={`یہ لفظ حذف ہو گیا تھا — واپس شامل کرنے کے لیے کلک کریں: ${delWord}`}
                              className="inline-block mx-1 px-1.5 py-0 rounded border border-dashed border-red-600 bg-red-50 text-red-800 text-[11px] font-sans cursor-pointer select-none"
                            >
                              حذف شدہ: {delWord}
                            </button>
                          ))}
                        </span>

                        {part.kind === 'quran' && part.quranVerified && part.refLabel && (
                          <span
                            className="mr-1 whitespace-nowrap opacity-90"
                            style={{
                              fontFamily: styles.ar.font,
                              fontSize: `${Math.max(11, Math.round(styles.ar.size * 0.88))}pt`,
                              color: styles.ar.color,
                            }}
                          >
                            {' '}
                            {part.refLabel}
                          </span>
                        )}

                        {part.kind === 'quran' && !part.quranVerified && (
                          <span
                            title="قرآنی آیت کی تصدیق نہ ہو سکی؛ آپ کا اصل متن برقرار رکھا گیا ہے"
                            className="inline-block mr-1.5 px-1.5 py-0.5 rounded bg-orange-100 border border-orange-300 text-orange-900 text-[11px] font-semibold font-sans align-middle select-none"
                          >
                            تصدیق کریں
                          </span>
                        )}
                      </span>
                    );
                  })}

                  {block.lineCoverageMismatch && (
                    <span className="block mt-1 px-2.5 py-1 rounded bg-red-50 border border-red-200 text-red-800 text-[11.5px] font-sans">
                      احتیاط: اس سطر کے اصل اور تقسیم شدہ متن میں فرق ہے — اصل سطر: {block.origLine}
                    </span>
                  )}
                </p>
              );
            })}
          </div>
        )}
      </div>

      {/* Diff List Drawer */}
      {showDiffList && diffEntries.length > 0 && (
        <div className="border-t border-red-200 bg-red-50/60 px-4 py-3 max-h-44 overflow-y-auto text-xs">
          <div className="flex items-center justify-between mb-2">
            <span className="font-semibold text-red-900">تبدیل یا حذف شدہ الفاظ کی فہرست</span>
            <button
              type="button"
              onClick={() => setShowDiffList(false)}
              className="text-red-700 hover:text-red-900 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex flex-col divide-y divide-red-200/70">
            {diffEntries.map((d, idx) => (
              <div key={idx} className="py-1.5 flex items-center justify-between gap-2">
                <span>
                  <strong>موجودہ:</strong> <span className="text-red-800">{d.found}</span>
                  {' ← '}
                  <strong>اصل:</strong> <span className="text-teal-800">{d.expected}</span>
                </span>
                <button
                  type="button"
                  onClick={() => scrollToPart(d.blockIdx, d.partIdx)}
                  className="px-2 py-0.5 rounded border border-red-200 bg-white text-slate-700 hover:bg-red-50 cursor-pointer"
                >
                  دیکھیں
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* JSON Inspector Drawer */}
      {showJson && result && (
        <pre
          dir="ltr"
          className="border-t border-slate-800 bg-slate-950 text-slate-200 p-4 max-h-72 overflow-auto text-xs font-mono leading-relaxed text-left"
        >
          {JSON.stringify(result.jsonExport, null, 2)}
        </pre>
      )}

      {/* Inline Word Fix Popover */}
      {popover && (
        <div
          dir="rtl"
          onClick={(e) => e.stopPropagation()}
          style={{ top: popover.top, left: popover.left }}
          className="fixed z-50 w-72 bg-white border border-slate-300 rounded-xl shadow-xl p-3 text-xs"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="font-bold text-slate-900">تبدیل شدہ لفظ کی اصلاح</span>
            <button
              type="button"
              onClick={() => setPopover(null)}
              aria-label="بند کریں"
              className="p-0.5 rounded text-slate-500 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-slate-600 mb-2">
            اصل لفظ: <strong className="text-teal-800">{popover.expected || 'نامعلوم'}</strong>
          </p>
          <input
            type="text"
            dir="rtl"
            autoFocus
            value={popoverDraft}
            onChange={(e) => setPopoverDraft(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-sm mb-2.5 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onEditToken(popover.blockIdx, popover.partIdx, popover.tokenIdx, popoverDraft);
                setPopover(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-teal-700 text-white font-semibold hover:bg-teal-800 cursor-pointer"
            >
              محفوظ کریں
            </button>
            <button
              type="button"
              onClick={() => {
                const next =
                  popover.expected && popover.expected !== '(اضافی لفظ)' ? popover.expected : '';
                onEditToken(popover.blockIdx, popover.partIdx, popover.tokenIdx, next);
                setPopover(null);
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-700 font-medium hover:bg-slate-50 cursor-pointer"
            >
              اصل لفظ بحال
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
