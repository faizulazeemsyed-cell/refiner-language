import { useEffect, useState } from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import type { UploadedImageItem } from '../lib/types';

interface LightboxModalProps {
  image: UploadedImageItem | null;
  index: number;
  onClose: () => void;
}

export default function LightboxModal({ image, index, onClose }: LightboxModalProps) {
  const [zoom, setZoom] = useState(1);

  useEffect(() => {
    setZoom(1);
  }, [image?.id]);

  useEffect(() => {
    if (!image) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [image, onClose]);

  if (!image) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 flex flex-col"
      role="dialog"
      aria-modal="true"
      aria-label={`تصویر ${index + 1}`}
    >
      <div className="px-4 py-3 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-3 text-white">
        <span className="text-sm font-semibold truncate">
          تصویر {index + 1}: {image.name}
        </span>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.35).toFixed(2))))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
          >
            <ZoomOut className="w-3.5 h-3.5" />
            زوم کم
          </button>
          <button
            type="button"
            onClick={() => setZoom(1)}
            className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono tabular-nums cursor-pointer"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(3.5, Number((z + 0.35).toFixed(2))))}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs cursor-pointer"
          >
            <ZoomIn className="w-3.5 h-3.5" />
            زوم زیادہ
          </button>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-red-600/90 hover:bg-red-600 text-xs font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            بند کریں
          </button>
        </div>
      </div>

      <div
        className="flex-1 overflow-auto flex items-center justify-center p-6"
        onClick={(e) => {
          if (e.target === e.currentTarget) onClose();
        }}
      >
        <img
          src={image.dataUrl}
          alt={image.name}
          style={{ transform: `scale(${zoom})`, transformOrigin: 'center center' }}
          className="max-w-[95%] max-h-[90%] rounded transition-transform duration-150"
        />
      </div>
    </div>
  );
}
