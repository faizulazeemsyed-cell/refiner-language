import { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronDown,
  ImagePlus,
  Loader2,
  ScanText,
  Trash2,
  X,
  ZoomIn,
} from 'lucide-react';
import type { UploadedImageItem } from '../lib/types';
import { mergeExtractedScreenshotLines } from '../lib/linguistics';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const ALLOWED_EXT = /\.(png|jpe?g|webp)$/i;

function inferMime(file: File): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  if (ALLOWED_TYPES.has(file.type)) {
    return file.type as 'image/png' | 'image/jpeg' | 'image/webp';
  }
  const lower = (file.name || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  return null;
}

const MAX_BASE64_LEN = 2_800_000;
const MAX_OCR_DIM = 2200;

function readFileDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`"${file.name || 'تصویر'}" پڑھی نہ جا سکی۔`));
    reader.readAsDataURL(file);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تصویر لوڈ نہ ہو سکی۔'));
    img.src = src;
  });
}

async function compressIfNeeded(
  dataUrl: string,
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp'
): Promise<{ dataUrl: string; base64: string; mimeType: 'image/png' | 'image/jpeg' | 'image/webp' }> {
  const commaIdx = dataUrl.indexOf(',');
  const rawBase64 = commaIdx !== -1 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  if (rawBase64.length <= MAX_BASE64_LEN) {
    return { dataUrl, base64: rawBase64, mimeType };
  }

  const img = await loadHtmlImage(dataUrl);
  const scale = Math.min(1, MAX_OCR_DIM / Math.max(img.width || 1, img.height || 1));
  const width = Math.max(1, Math.round((img.width || 1) * scale));
  const height = Math.max(1, Math.round((img.height || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return { dataUrl, base64: rawBase64, mimeType };

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  let quality = 0.88;
  let outUrl = canvas.toDataURL('image/jpeg', quality);
  let outBase64 = outUrl.slice(outUrl.indexOf(',') + 1);
  while (outBase64.length > MAX_BASE64_LEN && quality > 0.45) {
    quality -= 0.12;
    outUrl = canvas.toDataURL('image/jpeg', quality);
    outBase64 = outUrl.slice(outUrl.indexOf(',') + 1);
  }

  return { dataUrl: outUrl, base64: outBase64, mimeType: 'image/jpeg' };
}

async function readAsDataItem(file: File, id: number, customName?: string): Promise<UploadedImageItem> {
  const mimeType = inferMime(file);
  if (!mimeType) {
    throw new Error(`"${file.name || 'فائل'}" قبول نہیں: صرف PNG، JPG اور WEBP تصاویر شامل کی جا سکتی ہیں۔`);
  }
  const rawUrl = await readFileDataUrl(file);
  const processed = await compressIfNeeded(rawUrl, mimeType);
  return {
    id,
    name: customName || file.name || `اسکرین شاٹ ${id}`,
    mimeType: processed.mimeType,
    base64: processed.base64,
    dataUrl: processed.dataUrl,
    status: 'pending',
    extractedText: '',
    errorMsg: '',
    overlapSkipped: 0,
  };
}

function renderUnclearHighlighted(
  text: string,
  onClickMark: (markOrder: number) => void
) {
  const parts = text.split('[غیر واضح]');
  return parts.map((chunk, idx) => (
    <span key={idx}>
      {chunk}
      {idx < parts.length - 1 && (
        <button
          type="button"
          onClick={() => onClickMark(idx)}
          title="ترمیم کے لیے کلک کریں"
          className="inline-block mx-0.5 px-1.5 py-0 rounded bg-yellow-300 text-amber-950 border border-amber-600 font-semibold text-sm cursor-pointer hover:bg-yellow-200 transition-colors"
        >
          [غیر واضح]
        </button>
      )}
    </span>
  ));
}

interface ScreenshotPanelProps {
  images: UploadedImageItem[];
  onChangeImages: React.Dispatch<React.SetStateAction<UploadedImageItem[]>>;
  onSyncText: (combinedText: string) => void;
  onOpenZoom: (img: UploadedImageItem, index: number) => void;
  onNotify: (message: string) => void;
}

export default function ScreenshotPanel({
  images,
  onChangeImages,
  onSyncText,
  onOpenZoom,
  onNotify,
}: ScreenshotPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const nextIdRef = useRef(1);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRefs = useRef<Map<number, HTMLTextAreaElement>>(new Map());

  const [collapsed, setCollapsed] = useState(false);
  const [compareVisible, setCompareVisible] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragTargetIdx, setDragTargetIdx] = useState<number | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [progressFile, setProgressFile] = useState('');

  const addFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const added: UploadedImageItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (!ALLOWED_TYPES.has(file.type) && !ALLOWED_EXT.test(file.name || '')) {
        errors.push(`"${file.name || 'فائل'}" (صرف PNG، JPG اور WEBP قبول ہیں)`);
        continue;
      }
      try {
        const item = await readAsDataItem(file, nextIdRef.current++);
        added.push(item);
      } catch (err) {
        errors.push((err as Error).message);
      }
    }

    if (added.length > 0) {
      setCollapsed(false);
      onChangeImages((prev) => [...prev, ...added]);
      onNotify(`${added.length} تصویر(یں) شامل کر دی گئیں۔`);
    }
    if (errors.length > 0) {
      onNotify(`ناکام فائلیں: ${errors.join('، ')}`);
    }
  };

  // Global Ctrl+V screenshot paste listener (leaves normal text paste untouched)
  useEffect(() => {
    const handlePaste = async (e: ClipboardEvent) => {
      const items = Array.from(e.clipboardData?.items || []);
      const imgFiles: File[] = [];
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) imgFiles.push(f);
        }
      }
      if (imgFiles.length === 0) return;

      e.preventDefault();
      setCollapsed(false);
      const added: UploadedImageItem[] = [];
      for (const f of imgFiles) {
        if (!ALLOWED_TYPES.has(f.type)) {
          onNotify(`پیسٹ کی گئی تصویر (${f.type}) قبول نہیں؛ PNG، JPG یا WEBP استعمال کریں۔`);
          continue;
        }
        try {
          const ext = f.type.split('/')[1] || 'png';
          const id = nextIdRef.current++;
          const item = await readAsDataItem(f, id, `پیسٹ شدہ اسکرین شاٹ ${id}.${ext}`);
          added.push(item);
        } catch (err) {
          onNotify((err as Error).message);
        }
      }
      if (added.length > 0) {
        onChangeImages((prev) => [...prev, ...added]);
        onNotify(`${added.length} اسکرین شاٹ پیسٹ کر کے شامل کر دیا گیا۔`);
      }
    };

    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, [onChangeImages, onNotify]);

  const syncFromList = (list: UploadedImageItem[]) => {
    const doneIndices: number[] = [];
    const doneTexts: string[] = [];
    list.forEach((im, idx) => {
      if (im.status === 'done' && im.extractedText.trim().length > 0) {
        doneIndices.push(idx);
        doneTexts.push(im.extractedText);
      }
    });
    if (doneTexts.length === 0) {
      return list;
    }
    const { combinedText, overlapCounts } = mergeExtractedScreenshotLines(doneTexts);
    onSyncText(combinedText);
    const overlapByIdx = new Map<number, number>();
    doneIndices.forEach((origIdx, pos) => {
      overlapByIdx.set(origIdx, overlapCounts[pos] || 0);
    });
    return list.map((im, idx) => ({
      ...im,
      overlapSkipped: overlapByIdx.get(idx) ?? 0,
    }));
  };

  const handleRemove = (index: number) => {
    onChangeImages((prev) => {
      const next = prev.filter((_, i) => i !== index);
      return next.some((im) => im.status === 'done') ? syncFromList(next) : next;
    });
  };

  const handleMove = (index: number, delta: number) => {
    onChangeImages((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      next.splice(target, 0, moved);
      return next.some((im) => im.status === 'done') ? syncFromList(next) : next;
    });
  };

  const handleDropReorder = (targetIndex: number) => {
    if (dragIdx === null || dragIdx === targetIndex) {
      setDragIdx(null);
      setDragTargetIdx(null);
      return;
    }
    onChangeImages((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragIdx, 1);
      next.splice(targetIndex, 0, moved);
      return next.some((im) => im.status === 'done') ? syncFromList(next) : next;
    });
    setDragIdx(null);
    setDragTargetIdx(null);
  };

  const handleExtractAll = async () => {
    if (images.length === 0) {
      onNotify('پہلے کم از کم ایک تصویر شامل کریں۔');
      return;
    }

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setExtracting(true);
    setCollapsed(false);
    setCompareVisible(true);

    let working = [...images];
    let okCount = 0;
    let failCount = 0;

    try {
      for (let i = 0; i < working.length; i++) {
        if (ctrl.signal.aborted) break;
        const item = working[i];
        setProgressLabel(`تصویر ${i + 1} از ${working.length} سے متن نکالا جا رہا ہے...`);
        setProgressFile(item.name);

        working = working.map((im, idx) =>
          idx === i ? { ...im, status: 'busy', errorMsg: '' } : im
        );
        onChangeImages(working);

        try {
          const res = await fetch('/api/ocr', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: ctrl.signal,
            body: JSON.stringify({ mimeType: item.mimeType, base64: item.base64 }),
          });
          const rawBody = await res.text();
          let data: { readable?: boolean; error_ur?: string; text?: string } = {};
          try {
            data = JSON.parse(rawBody) as { readable?: boolean; error_ur?: string; text?: string };
          } catch {
            if (res.status === 413) {
              throw new Error('تصویر کا سائز سرور کی حد سے بڑا ہے۔ براہ کرم چھوٹی تصویر اپلوڈ کریں۔');
            }
            if (res.status === 504) {
              throw new Error('تصویر پڑھنے میں زیادہ وقت لگا۔ براہ کرم دوبارہ کوشش کریں۔');
            }
            throw new Error(`سرور سے غیر متوقع جواب موصول ہوا (${res.status})۔`);
          }
          if (!res.ok || data.readable === false || !data.text?.trim()) {
            throw new Error(data.error_ur || 'یہ تصویر پڑھی نہ جا سکی۔');
          }
          working = working.map((im, idx) =>
            idx === i ? { ...im, status: 'done', extractedText: data.text!, errorMsg: '' } : im
          );
          okCount++;
        } catch (err) {
          if ((err as Error).name === 'AbortError') throw err;
          working = working.map((im, idx) =>
            idx === i
              ? { ...im, status: 'error', extractedText: '', errorMsg: (err as Error).message || 'تصویر پڑھی نہ جا سکی۔' }
              : im
          );
          failCount++;
        }

        working = syncFromList(working);
        onChangeImages(working);
      }

      if (failCount === 0 && okCount > 0) {
        onNotify(`تمام ${okCount} تصاویر سے متن کامیابی سے نکال لیا گیا۔`);
      } else if (okCount > 0) {
        onNotify(`${okCount} تصاویر مکمل ہوئیں، ${failCount} میں خرابی پیش آئی۔`);
      } else if (failCount > 0) {
        onNotify('کسی تصویر سے متن نہ نکالا جا سکا؛ نیچے موازنہ کارڈ میں تفصیل دیکھیں۔');
      }
    } catch (err) {
      if ((err as Error).name === 'AbortError') {
        onChangeImages((prev) =>
          prev.map((im) => (im.status === 'busy' ? { ...im, status: 'pending' } : im))
        );
        onNotify('متن نکالنے کا عمل منسوخ کر دیا گیا۔');
      }
    } finally {
      setExtracting(false);
      setProgressLabel('');
      setProgressFile('');
      abortRef.current = null;
    }
  };

  const handleCardTextChange = (idx: number, value: string) => {
    onChangeImages((prev) => {
      const next = prev.map((im, i) => (i === idx ? { ...im, extractedText: value } : im));
      return syncFromList(next);
    });
  };

  const focusUnclearMark = (imgId: number, markOrder: number) => {
    const ta = textareaRefs.current.get(imgId);
    if (!ta) return;
    let pos = -1;
    let from = 0;
    for (let k = 0; k <= markOrder; k++) {
      pos = ta.value.indexOf('[غیر واضح]', from);
      if (pos === -1) break;
      from = pos + 10;
    }
    if (pos !== -1) {
      ta.focus();
      ta.setSelectionRange(pos, pos + 10);
    }
  };

  const processedCount = images.filter((im) => im.status === 'done' || im.status === 'error').length;

  return (
    <section
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
      onDragEnter={(e) => {
        if (dragIdx !== null) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragOver={(e) => {
        if (dragIdx !== null) return;
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={(e) => {
        if (dragIdx !== null) return;
        if (!e.currentTarget.contains(e.relatedTarget as Node)) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (dragIdx !== null) return;
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer?.files?.length) {
          void addFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Header */}
      <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            اسکرین شاٹ یا تصویر سے متن
          </h2>
          <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
            · {images.length} تصاویر
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            multiple
            className="hidden"
            onChange={(e) => {
              if (e.target.files) void addFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            تصاویر اپلوڈ کریں
          </button>

          <button
            type="button"
            disabled={images.length === 0 || extracting}
            onClick={() => void handleExtractAll()}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            {extracting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ScanText className="w-3.5 h-3.5" />}
            متن نکالیں
          </button>

          {extracting && (
            <button
              type="button"
              onClick={() => abortRef.current?.abort()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-semibold hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              منسوخ کریں
            </button>
          )}

          {images.length > 0 && !extracting && (
            <button
              type="button"
              onClick={() => {
                onChangeImages([]);
                onNotify('تمام تصاویر ہٹا دی گئیں۔');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 bg-white text-red-700 text-xs font-medium hover:bg-red-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              صاف کریں
            </button>
          )}

          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'کھولیں' : 'سمیٹیں'}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 text-xs hover:bg-slate-100 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {collapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            {collapsed ? 'کھولیں' : 'سمیٹیں'}
          </button>
        </div>
      </div>

      {/* Live Progress */}
      {extracting && (
        <div className="px-4 py-2.5 bg-teal-50 border-b border-teal-200 flex flex-wrap items-center justify-between gap-2 text-xs text-teal-900">
          <div className="flex items-center gap-2">
            <Loader2 className="w-4 h-4 animate-spin text-teal-700" />
            <span className="font-semibold">{progressLabel}</span>
          </div>
          <span className="text-teal-700 truncate max-w-xs" dir="ltr">
            {progressFile}
          </span>
        </div>
      )}

      {!collapsed && (
        <div className="p-4 flex flex-col gap-4">
          {/* Dropzone */}
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`border-2 border-dashed rounded-lg px-4 py-5 text-center cursor-pointer transition-colors ${
              isDragOver
                ? 'border-teal-600 bg-teal-50/70'
                : 'border-slate-300 bg-slate-50/70 hover:border-teal-500 hover:bg-teal-50/30'
            }`}
          >
            <p className="text-sm font-semibold text-slate-800">
              تصاویر یا اسکرین شاٹس یہاں ڈراپ کریں، کلک کر کے چنیں، یا{' '}
              <kbd className="px-1.5 py-0.5 text-xs font-mono bg-white border border-slate-300 rounded">
                Ctrl+V
              </kbd>{' '}
              سے پیسٹ کریں
            </p>
            <p className="text-xs text-slate-500 mt-1">
              PNG · JPG · WEBP — ایک ساتھ متعدد تصاویر شامل کریں، ترتیب بدلیں یا ہٹائیں
            </p>
          </div>

          {/* Thumbnail Strip */}
          {images.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-3">
              {images.map((img, idx) => (
                <div
                  key={img.id}
                  draggable
                  onDragStart={() => setDragIdx(idx)}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragTargetIdx(null);
                  }}
                  onDragOver={(e) => {
                    if (dragIdx === null) return;
                    e.preventDefault();
                    setDragTargetIdx(idx);
                  }}
                  onDrop={(e) => {
                    if (dragIdx === null) return;
                    e.preventDefault();
                    e.stopPropagation();
                    handleDropReorder(idx);
                  }}
                  className={`border rounded-lg overflow-hidden bg-white flex flex-col cursor-grab active:cursor-grabbing transition-opacity ${
                    dragIdx === idx ? 'opacity-40' : 'opacity-100'
                  } ${
                    dragTargetIdx === idx && dragIdx !== idx
                      ? 'border-teal-600 ring-2 ring-teal-500/30'
                      : 'border-slate-200'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenZoom(img, idx)}
                    className="relative h-24 w-full bg-slate-900 flex items-center justify-center overflow-hidden cursor-zoom-in group"
                    title="تصویر بڑی دیکھیں"
                  >
                    <img
                      src={img.dataUrl}
                      alt={img.name}
                      className="max-h-full max-w-full object-contain"
                    />
                    <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/85 text-white text-[11px] font-mono tabular-nums font-medium">
                      {idx + 1}
                    </span>
                    <span className="opacity-0 group-hover:opacity-100 transition-opacity absolute inset-0 bg-slate-900/35 flex items-center justify-center">
                      <ZoomIn className="w-5 h-5 text-white" />
                    </span>
                  </button>

                  <div className="p-2 border-t border-slate-100 bg-slate-50 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-1 text-[11px]">
                      <span className="truncate font-medium text-slate-700" title={img.name}>
                        {img.name}
                      </span>
                    </div>
                    <div className="text-[11px] font-medium">
                      {img.status === 'pending' && <span className="text-slate-500">تیار</span>}
                      {img.status === 'busy' && <span className="text-teal-700">نکالا جا رہا ہے...</span>}
                      {img.status === 'done' && <span className="text-emerald-700">مکمل</span>}
                      {img.status === 'error' && <span className="text-red-700">خرابی</span>}
                    </div>
                    <div className="flex items-center justify-between gap-1 pt-0.5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMove(idx, -1)}
                          title="پہلے لائیں"
                          aria-label="پہلے لائیں"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === images.length - 1}
                          onClick={() => handleMove(idx, 1)}
                          title="بعد میں لے جائیں"
                          aria-label="بعد میں لے جائیں"
                          className="p-1 rounded border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
                        >
                          <ChevronLeft className="w-3 h-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemove(idx)}
                        title="ہٹائیں"
                        aria-label="تصویر ہٹائیں"
                        className="p-1 rounded border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Side-by-Side Comparison */}
          {processedCount > 0 && (
            <div className="border-t border-slate-200 pt-4 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-slate-800">
                  تصویر اور نکالے گئے متن کا موازنہ (ترمیم کرنے پر ان پٹ باکس خودکار اپڈیٹ ہو گا)
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onChangeImages((prev) => syncFromList(prev));
                      onNotify('تمام تصاویر کا متن ان پٹ باکس میں دوبارہ یکجا کر دیا گیا۔');
                    }}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    دوبارہ یکجا کریں
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareVisible((v) => !v)}
                    className="px-2.5 py-1 rounded-md border border-slate-200 bg-white text-xs text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
                  >
                    {compareVisible ? 'موازنہ چھپائیں' : 'موازنہ دکھائیں'}
                  </button>
                </div>
              </div>

              {compareVisible && (
                <div className="flex flex-col gap-3">
                  {images.map((img, idx) => {
                    if (img.status === 'pending' || img.status === 'busy') return null;
                    const unclearCount = (img.extractedText.match(/\[غیر واضح\]/g) || []).length;

                    return (
                      <div
                        key={img.id}
                        className="border border-slate-200 rounded-lg overflow-hidden bg-white"
                      >
                        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-900">
                              تصویر {idx + 1}: {img.name}
                            </span>
                            {unclearCount > 0 && (
                              <span className="text-amber-800 font-semibold">
                                · {unclearCount} غیر واضح
                              </span>
                            )}
                            {img.overlapSkipped > 0 && (
                              <span className="text-emerald-700 font-medium">
                                · {img.overlapSkipped} متکرر سطریں یکجا
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => onOpenZoom(img, idx)}
                            className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 cursor-pointer"
                          >
                            <ZoomIn className="w-3.5 h-3.5" />
                            زوم کریں
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2">
                          <button
                            type="button"
                            onClick={() => onOpenZoom(img, idx)}
                            className="bg-slate-950 p-3 flex items-center justify-center max-h-80 overflow-auto md:border-l md:border-slate-200 cursor-zoom-in"
                          >
                            <img
                              src={img.dataUrl}
                              alt={`Screenshot ${idx + 1}`}
                              className="max-h-72 max-w-full object-contain rounded"
                            />
                          </button>

                          <div className="p-3 flex flex-col gap-2">
                            {img.status === 'error' ? (
                              <div className="p-3 rounded-md border border-red-200 bg-red-50 text-red-800 text-xs leading-relaxed">
                                <strong>خرابی:</strong> {img.errorMsg}
                              </div>
                            ) : (
                              <>
                                {unclearCount > 0 && (
                                  <div
                                    dir="rtl"
                                    className="p-2.5 rounded-md border border-amber-200 bg-amber-50/60 text-sm leading-8 max-h-32 overflow-y-auto whitespace-pre-wrap"
                                  >
                                    {renderUnclearHighlighted(img.extractedText, (order) =>
                                      focusUnclearMark(img.id, order)
                                    )}
                                  </div>
                                )}
                                <textarea
                                  ref={(el) => {
                                    if (el) textareaRefs.current.set(img.id, el);
                                    else textareaRefs.current.delete(img.id);
                                  }}
                                  dir="rtl"
                                  value={img.extractedText}
                                  onChange={(e) => handleCardTextChange(idx, e.target.value)}
                                  className="w-full min-h-[150px] p-2.5 rounded-md border border-slate-200 text-[15px] leading-8 focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600 resize-y"
                                  placeholder="نکالا گیا متن..."
                                />
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
