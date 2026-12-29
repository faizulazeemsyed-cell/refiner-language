import { useEffect, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { AppearanceSettings, LangCode, LangStyle } from '../lib/types';
import { DEFAULT_APPEARANCE, FONT_OPTIONS } from '../lib/linguistics';

interface AppearanceModalProps {
  open: boolean;
  value: AppearanceSettings;
  onSave: (next: AppearanceSettings) => void;
  onClose: () => void;
}

const LANG_META: Array<{ key: LangCode; title: string; sample: string }> = [
  { key: 'ar', title: 'عربی (Arabic)', sample: 'اَلْحَمْدُ لِلَّهِ رَبِّ الْعَالَمِينَ' },
  { key: 'ur', title: 'اردو (Urdu)', sample: 'اِس کتاب میں خُدا کا ذکر ہے' },
  { key: 'fa', title: 'فارسی (Farsi)', sample: 'کتابِ فارسی و گفتارِ نیک' },
];

export default function AppearanceModal({ open, value, onSave, onClose }: AppearanceModalProps) {
  const [draft, setDraft] = useState<AppearanceSettings>(value);
  const [customFontMode, setCustomFontMode] = useState<Record<LangCode, boolean>>({
    ar: false,
    ur: false,
    fa: false,
  });

  useEffect(() => {
    if (!open) return;
    setDraft(value);
    setCustomFontMode({
      ar: !FONT_OPTIONS.ar.some((o) => o.value === value.ar.font),
      ur: !FONT_OPTIONS.ur.some((o) => o.value === value.ur.font),
      fa: !FONT_OPTIONS.fa.some((o) => o.value === value.fa.font),
    });
  }, [open, value]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const updateLang = (lang: LangCode, patch: Partial<LangStyle>) => {
    setDraft((prev) => ({
      ...prev,
      [lang]: { ...prev[lang], ...patch },
    }));
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="ظاہری شکل کی ترتیبات"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl border border-slate-200 w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">فونٹ، سائز اور رنگ کی ترتیبات</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ورڈ میں کاپی اور .doc ڈاؤن لوڈ کرتے وقت یہ تمام فارمیٹنگ برقرار رہے گی
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بند کریں"
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto flex flex-col gap-4">
          {LANG_META.map(({ key, title, sample }) => {
            const st = draft[key];
            const options = FONT_OPTIONS[key];
            const isCustom = customFontMode[key];
            const selectVal = isCustom ? 'custom' : st.font;

            return (
              <div
                key={key}
                className="border border-slate-200 rounded-lg p-4 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2">
                  <span className="text-sm font-semibold text-slate-900">{title}</span>
                  <span
                    dir="rtl"
                    lang={key}
                    style={{
                      fontFamily: st.font,
                      fontSize: `${Math.min(26, st.size)}pt`,
                      color: st.color,
                    }}
                  >
                    {sample}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="flex flex-col gap-1 sm:col-span-1">
                    <label className="text-xs font-medium text-slate-700">فونٹ</label>
                    <select
                      value={selectVal}
                      onChange={(e) => {
                        if (e.target.value === 'custom') {
                          setCustomFontMode((prev) => ({ ...prev, [key]: true }));
                        } else {
                          setCustomFontMode((prev) => ({ ...prev, [key]: false }));
                          updateLang(key, { font: e.target.value });
                        }
                      }}
                      className="px-2.5 py-2 rounded-lg border border-slate-300 bg-white text-xs focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                    >
                      {options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="custom">کسٹم فونٹ...</option>
                    </select>
                    {isCustom && (
                      <input
                        type="text"
                        dir="ltr"
                        value={st.font}
                        onChange={(e) => updateLang(key, { font: e.target.value })}
                        placeholder="مثلاً: Traditional Arabic"
                        className="mt-1 px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs focus:outline-none focus:border-teal-600"
                      />
                    )}
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-700">سائز (pt)</label>
                    <input
                      type="number"
                      min={8}
                      max={48}
                      step={1}
                      value={st.size}
                      onChange={(e) =>
                        updateLang(key, {
                          size: Math.min(48, Math.max(8, Number(e.target.value) || DEFAULT_APPEARANCE[key].size)),
                        })
                      }
                      className="px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono tabular-nums focus:outline-none focus:ring-2 focus:ring-teal-600/20 focus:border-teal-600"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-xs font-medium text-slate-700">رنگ</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={/^#[0-9a-fA-F]{6}$/.test(st.color) ? st.color : DEFAULT_APPEARANCE[key].color}
                        onChange={(e) => updateLang(key, { color: e.target.value })}
                        className="w-11 h-9 p-0.5 rounded border border-slate-300 bg-white cursor-pointer"
                      />
                      <input
                        type="text"
                        dir="ltr"
                        value={st.color}
                        onChange={(e) => updateLang(key, { color: e.target.value })}
                        className="flex-1 min-w-0 px-2.5 py-2 rounded-lg border border-slate-300 text-xs font-mono focus:outline-none focus:border-teal-600"
                      />
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setDraft(DEFAULT_APPEARANCE);
              setCustomFontMode({ ar: false, ur: false, fa: false });
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            ڈیفالٹ بحال کریں
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              منسوخ
            </button>
            <button
              type="button"
              onClick={() => {
                onSave({
                  ar: {
                    ...draft.ar,
                    font: draft.ar.font.trim() || DEFAULT_APPEARANCE.ar.font,
                    color: /^#[0-9a-fA-F]{6}$/.test(draft.ar.color) ? draft.ar.color : DEFAULT_APPEARANCE.ar.color,
                  },
                  ur: {
                    ...draft.ur,
                    font: draft.ur.font.trim() || DEFAULT_APPEARANCE.ur.font,
                    color: /^#[0-9a-fA-F]{6}$/.test(draft.ur.color) ? draft.ur.color : DEFAULT_APPEARANCE.ur.color,
                  },
                  fa: {
                    ...draft.fa,
                    font: draft.fa.font.trim() || DEFAULT_APPEARANCE.fa.font,
                    color: /^#[0-9a-fA-F]{6}$/.test(draft.fa.color) ? draft.fa.color : DEFAULT_APPEARANCE.fa.color,
                  },
                });
                onClose();
              }}
              className="px-4 py-1.5 rounded-lg bg-teal-700 text-white text-xs font-semibold hover:bg-teal-800 cursor-pointer"
            >
              محفوظ کریں
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
