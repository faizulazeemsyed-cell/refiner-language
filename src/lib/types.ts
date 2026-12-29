export type LangCode = 'ar' | 'ur' | 'fa';
export type TranslateLang = 'ur' | 'ar' | 'fa' | 'en';
export type PartKind = 'text' | 'quran' | 'hadith_dua';

export interface LangStyle {
  font: string;
  size: number;
  color: string;
}

export interface AppearanceSettings {
  ar: LangStyle;
  ur: LangStyle;
  fa: LangStyle;
}

export interface DiffToken {
  raw: string;
  changed: boolean;
  expectedOrig: string | null;
}

export interface PartDiff {
  tokens: DiffToken[];
  deletions: string[];
}

export interface RawAiPart {
  lang: LangCode;
  kind: PartKind;
  orig: string;
  text: string;
  surah?: number | null;
  ayah_start?: number | null;
  ayah_end?: number | null;
  confidence?: 'high' | 'medium' | 'low';
  open_punct?: string;
  close_punct?: string;
  has_ref_already?: boolean;
}

export interface ProcessedPart {
  lang: LangCode;
  kind: PartKind;
  orig: string;
  text: string;
  quranVerified?: boolean;
  refLabel?: string;
  qMatchedSlice?: boolean[];
  surah?: number | null;
  ayahStart?: number | null;
  ayahEnd?: number | null;
  diff: PartDiff;
}

export interface ProcessedBlock {
  empty: boolean;
  origLine: string;
  lineCoverageMismatch: boolean;
  parts: ProcessedPart[];
}

export interface ResultDocument {
  mode: 'refine' | 'translate';
  targetLang?: TranslateLang;
  blocks: ProcessedBlock[];
  jsonExport: Record<string, unknown>;
}

export interface UploadedImageItem {
  id: number;
  name: string;
  mimeType: 'image/png' | 'image/jpeg' | 'image/webp';
  base64: string;
  dataUrl: string;
  status: 'pending' | 'busy' | 'done' | 'error';
  extractedText: string;
  errorMsg: string;
  overlapSkipped: number;
}
