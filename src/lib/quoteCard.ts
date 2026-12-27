import type { ReaderTheme } from '../types/domain';

interface QuoteThemePalette {
  bg: string;
  card: string;
  border: string;
  accent: string;
  text: string;
  muted: string;
}

const PALETTES: Record<ReaderTheme, QuoteThemePalette> = {
  day: {
    bg: '#f2ede2',
    card: '#ffffff',
    border: '#e2ddd2',
    accent: '#7c4a2d',
    text: '#1f1e1b',
    muted: '#6d665a',
  },
  sepia: {
    bg: '#e5d8c0',
    card: '#f7f0e2',
    border: '#d6c5a9',
    accent: '#824926',
    text: '#3b2e20',
    muted: '#6d5b47',
  },
  night: {
    bg: '#121210',
    card: '#24221f',
    border: '#3a352e',
    accent: '#d18f62',
    text: '#ece5d8',
    muted: '#aaa192',
  },
};

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines: string[] = [];
  let line = '';

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (line && lines.length < maxLines) {
    lines.push(line);
  }
  const usedWords = lines.join(' ').split(' ').filter(Boolean).length;
  if (usedWords < words.length && lines.length > 0) {
    lines[lines.length - 1] = `${lines[lines.length - 1].replace(/[.,;:\s]+$/, '')}…`;
  }
  return lines;
}

/**
 * Renders a shareable 1080×1080 warm editorial quote card PNG via HTML5 Canvas.
 */
export function downloadQuoteCardPng(params: {
  quote: string;
  bookTitle: string;
  author?: string;
  pageNumber: number;
  theme?: ReaderTheme;
}): void {
  const palette = PALETTES[params.theme ?? 'sepia'];
  const size = 1080;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Outer warm canvas
  ctx.fillStyle = palette.bg;
  ctx.fillRect(0, 0, size, size);

  // Inner parchment card
  const pad = 80;
  const cardW = size - pad * 2;
  const cardH = size - pad * 2;
  ctx.fillStyle = palette.card;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.roundRect(pad, pad, cardW, cardH, 36);
  ctx.fill();
  ctx.stroke();

  // Accent bar
  ctx.fillStyle = palette.accent;
  ctx.beginPath();
  ctx.roundRect(pad + 72, pad + 88, 72, 8, 4);
  ctx.fill();

  // Quote mark
  ctx.fillStyle = palette.accent;
  ctx.font = 'bold 96px Georgia, serif';
  ctx.fillText('“', pad + 64, pad + 195);

  // Wrapped quote body
  const quoteText = params.quote.trim();
  const fontSize = quoteText.length > 260 ? 34 : quoteText.length > 140 ? 40 : 48;
  const lineHeight = Math.round(fontSize * 1.48);
  ctx.fillStyle = palette.text;
  ctx.font = `italic ${fontSize}px Georgia, serif`;
  const lines = wrapCanvasText(ctx, quoteText, cardW - 144, 10);
  let y = pad + 260;
  for (const l of lines) {
    ctx.fillText(l, pad + 72, y);
    y += lineHeight;
  }

  // Footer rule
  const footerY = size - pad - 148;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(pad + 72, footerY);
  ctx.lineTo(size - pad - 72, footerY);
  ctx.stroke();

  // Book title / author / page
  ctx.fillStyle = palette.text;
  ctx.font = '600 28px Inter, Arial, sans-serif';
  const titleLines = wrapCanvasText(ctx, params.bookTitle, cardW - 280, 1);
  ctx.fillText(titleLines[0] ?? params.bookTitle, pad + 72, footerY + 52);

  ctx.fillStyle = palette.muted;
  ctx.font = '400 22px Inter, Arial, sans-serif';
  const meta = `${params.author ? `${params.author} · ` : ''}Page ${params.pageNumber}`;
  ctx.fillText(meta, pad + 72, footerY + 90);

  // Brand mark
  ctx.fillStyle = palette.accent;
  ctx.font = '600 22px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText('Dogear', size - pad - 72, footerY + 72);

  const link = document.createElement('a');
  const slug =
    params.bookTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'quote';
  link.download = `${slug}-p${params.pageNumber}-quote.png`;
  link.href = canvas.toDataURL('image/png');
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
