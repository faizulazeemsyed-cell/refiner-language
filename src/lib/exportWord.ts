import type { AppearanceSettings, ResultDocument } from './types';

function escapeHtml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function primaryFontName(fontCss: string): string {
  const first = String(fontCss || '').split(',')[0].trim();
  return first.replace(/^['"]|['"]$/g, '') || 'Arial';
}

/**
 * Generates clean Word-compatible HTML WITHOUT any preview-only notes
 * ("اعراب کی تصدیق کریں" or "تصدیق کریں").
 */
export function buildCleanWordHtml(
  result: ResultDocument,
  styles: AppearanceSettings,
  forFullFile = false
): string {
  const isLtrTrans = result.mode === 'translate' && result.targetLang === 'en';
  const dirAttr = isLtrTrans ? 'ltr' : 'rtl';
  const alignCss = isLtrTrans ? 'left' : 'right';

  const bodyContent = result.blocks
    .map((block) => {
      if (block.empty) {
        return `<p dir="${dirAttr}" style="direction:${dirAttr}; text-align:${alignCss}; margin:0 0 8pt 0;">&nbsp;</p>`;
      }
      const spans = block.parts
        .map((part) => {
          if (isLtrTrans) {
            return `<span dir="ltr" lang="en" style="font-family:'Calibri', 'Segoe UI', sans-serif; font-size:12pt; color:#000000;">${escapeHtml(part.text)}</span>`;
          }
          const st = styles[part.lang] || styles.ur;
          const bidiFont = primaryFontName(st.font);
          const spanStyle = `font-family:${st.font}; mso-ascii-font-family:${st.font}; mso-hansi-font-family:${st.font}; mso-bidi-font-family:'${bidiFont}'; font-size:${st.size}pt; color:${st.color};`;

          let out = `<span dir="rtl" lang="${part.lang}" style="${spanStyle}">${escapeHtml(part.text)}</span>`;
          if (part.kind === 'quran' && part.quranVerified && part.refLabel) {
            const arSt = styles.ar;
            const arBidi = primaryFontName(arSt.font);
            const refStyle = `font-family:${arSt.font}; mso-ascii-font-family:${arSt.font}; mso-hansi-font-family:${arSt.font}; mso-bidi-font-family:'${arBidi}'; font-size:${arSt.size}pt; color:${arSt.color};`;
            out += ` <span dir="rtl" lang="ar" style="${refStyle}">${escapeHtml(part.refLabel)}</span>`;
          }
          return out;
        })
        .join('');

      return `<p dir="${dirAttr}" style="direction:${dirAttr}; text-align:${alignCss}; margin:0 0 10pt 0; line-height:1.85;">${spans}</p>`;
    })
    .join('\n');

  if (!forFullFile) {
    return `<div dir="${dirAttr}" style="direction:${dirAttr}; text-align:${alignCss};">${bodyContent}</div>`;
  }

  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" dir="${dirAttr}">
<head>
<meta charset="utf-8" />
<title>Refiner Language</title>
<style>
  @page { margin: 1in; }
  body { direction: ${dirAttr}; text-align: ${alignCss}; }
</style>
</head>
<body dir="${dirAttr}" style="direction:${dirAttr}; text-align:${alignCss};">
${bodyContent}
</body>
</html>`;
}

export function buildCleanPlainText(result: ResultDocument): string {
  return result.blocks
    .map((block) => {
      if (block.empty) return '';
      return block.parts
        .map((part) => {
          if (part.kind === 'quran' && part.quranVerified && part.refLabel) {
            return `${part.text} ${part.refLabel}`;
          }
          return part.text;
        })
        .join('');
    })
    .join('\n');
}

export async function copyFormattedForWord(
  result: ResultDocument,
  styles: AppearanceSettings
): Promise<void> {
  const html = buildCleanWordHtml(result, styles, false);
  const plain = buildCleanPlainText(result);

  if (navigator.clipboard && typeof window.ClipboardItem !== 'undefined') {
    try {
      const item = new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([plain], { type: 'text/plain' }),
      });
      await navigator.clipboard.write([item]);
      return;
    } catch {
      // Fallback below
    }
  }

  const temp = document.createElement('div');
  temp.setAttribute('contenteditable', 'true');
  temp.style.position = 'fixed';
  temp.style.left = '-9999px';
  temp.innerHTML = html;
  document.body.appendChild(temp);
  const range = document.createRange();
  range.selectNodeContents(temp);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  document.execCommand('copy');
  sel?.removeAllRanges();
  document.body.removeChild(temp);
}

export async function copyPlain(result: ResultDocument): Promise<void> {
  const plain = buildCleanPlainText(result);
  try {
    await navigator.clipboard.writeText(plain);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = plain;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
}

export function downloadWordDocument(
  result: ResultDocument,
  styles: AppearanceSettings
): void {
  const docHtml = buildCleanWordHtml(result, styles, true);
  const blob = new Blob(['\ufeff', docHtml], { type: 'application/msword;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Refiner_Language_${new Date().toISOString().slice(0, 10)}.doc`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
