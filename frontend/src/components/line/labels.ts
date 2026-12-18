type TextMeasurer = (text: string) => number;
const measurerCache = new Map<string, TextMeasurer>();
let measureCanvas: CanvasRenderingContext2D | null | undefined;

/** 优先用 canvas 精确测量文本宽度；无 canvas 环境时按字符估算（CJK 1em，其余约 0.6em）。 */
export function measurerFor(font: string, fontSize: number): TextMeasurer {
  const cached = measurerCache.get(font);
  if (cached) return cached;
  if (measureCanvas === undefined) {
    measureCanvas = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;
  }
  const ctx = measureCanvas;
  const widths = new Map<string, number>();
  const measure: TextMeasurer = (text) => {
    let w = widths.get(text);
    if (w == null) {
      if (ctx) {
        ctx.font = font;
        w = ctx.measureText(text).width;
      } else {
        w = [...text].reduce((sum, ch) => sum + (isCjk(ch) ? 1 : 0.6) * fontSize, 0);
      }
      widths.set(text, w);
    }
    return w;
  };
  measurerCache.set(font, measure);
  return measure;
}

const CJK_RANGE = '\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef';
const CJK_CHAR = new RegExp(`[${CJK_RANGE}]`);
// 断行单元：单个 CJK 字符 | 空白 | 非 CJK 单词（可带尾随连字符）| 单独连字符
const WRAP_TOKEN = new RegExp(`[${CJK_RANGE}]|\\s+|[^\\s${CJK_RANGE}-]+-?|-`, 'g');

function isCjk(ch: string): boolean {
  return CJK_CHAR.test(ch);
}

/** 单行截断：超出 maxWidth 时保留尽可能多的前缀并以"…"结尾（去掉截断处的尾随空白）。 */
export function truncateText(text: string, maxWidth: number, measure: TextMeasurer): string {
  if (!text || !(maxWidth > 0) || measure(text) <= maxWidth) return text;
  const chars = [...text];
  const fits = (n: number) => measure(chars.slice(0, n).join('').trimEnd() + '…') <= maxWidth;
  // 二分查找能放下的最长前缀
  let lo = 0;
  let hi = chars.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (fits(mid)) lo = mid;
    else hi = mid - 1;
  }
  return chars.slice(0, lo).join('').trimEnd() + '…';
}

/**
 * 贪心换行：CJK 字符可在任意字间断开，其余文字按空格/连字符断词，
 * 单词本身超宽时再按字符拆分。每行至少保留一个字符。
 */
export function wrapText(text: string, maxWidth: number, measure: TextMeasurer): string[] {
  if (!text) return [];
  if (!(maxWidth > 0) || measure(text) <= maxWidth) return [text];

  const tokens = text.match(WRAP_TOKEN) ?? [text];
  const lines: string[] = [];
  let current = '';
  const push = () => {
    const trimmed = current.trim();
    if (trimmed) lines.push(trimmed);
    current = '';
  };

  for (const token of tokens) {
    if (/^\s+$/.test(token)) {
      if (current) current += token;
      continue;
    }
    if (measure(current + token) <= maxWidth) {
      current += token;
      continue;
    }
    if (current.trim()) push();
    if (measure(token) <= maxWidth) {
      current = token;
      continue;
    }
    // 超长单词按字符拆分
    for (const ch of token) {
      if (current && measure(current + ch) > maxWidth) push();
      current += ch;
    }
  }
  push();
  return lines.length > 0 ? lines : [text];
}
