/**
 * LexiLab accessibility & STEM transform engine.
 *
 * Everything in here is pure, deterministic and dependency-free so it can be
 * unit-tested, run offline and reused in any JS runtime.
 *
 *  1. Typography transforms  : syllables, Bionic Reading fixation weighting
 *  2. Readability analysis   : Flesch-Kincaid, reading ease, cognitive load
 *  3. Math-to-speech         : LaTeX -> plain spoken English
 *  4. WCAG 2.2 colour maths  : relative luminance, contrast ratio, AA / AAA
 */

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n));
const round = (n: number, places = 1): number => {
  const f = 10 ** places;
  return Math.round(n * f) / f;
};

export interface MathSegment {
  type: 'text' | 'math';
  value: string;
  /** true for $$...$$ display math */
  display?: boolean;
}

const MATH_RE = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\(([\s\S]+?)\\\)|\\\[([\s\S]+?)\\\]/g;

/** Splits text into plain-text and math segments ($..$, $$..$$, \(..\), \[..\]). */
export function splitMath(text: string): MathSegment[] {
  const out: MathSegment[] = [];
  if (!text) return out;
  let last = 0;
  for (const m of text.matchAll(MATH_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) out.push({ type: 'text', value: text.slice(last, idx) });
    const display = m[1] !== undefined || m[4] !== undefined;
    out.push({ type: 'math', value: (m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').trim(), display });
    last = idx + m[0].length;
  }
  if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
  return out;
}

/** Lists every formula found in a block of text. */
export function extractMath(text: string): string[] {
  return splitMath(text)
    .filter((s) => s.type === 'math' && s.value.length > 0)
    .map((s) => s.value);
}

const PH_OPEN = '\uE000';
const PH_CLOSE = '\uE001';

/** Replaces formulas with single-token placeholders so they are never split. */
function protectMath(text: string): { text: string; restore: (s: string) => string } {
  const store: string[] = [];
  const protectedText = splitMath(text)
    .map((s) => {
      if (s.type === 'text') return s.value;
      const raw = s.display ? `$$${s.value}$$` : `$${s.value}$`;
      store.push(raw);
      return `${PH_OPEN}${store.length - 1}${PH_CLOSE}`;
    })
    .join('');
  const restore = (s: string): string =>
    s.replace(new RegExp(`${PH_OPEN}(\\d+)${PH_CLOSE}`, 'g'), (m, i: string) => store[Number(i)] ?? m);
  return { text: protectedText, restore };
}

/* ------------------------------------------------------------------ */
/* 1. Syllables & Bionic Reading                                       */
/* ------------------------------------------------------------------ */

const isVowelAt = (w: string, i: number): boolean => {
  const c = w[i];
  if (c === 'a' || c === 'e' || c === 'i' || c === 'o' || c === 'u') {
    return !(c === 'u' && w[i - 1] === 'q'); // "qu" behaves as a consonant cluster
  }
  if (c === 'y') return !(i === 0 && i + 1 < w.length && 'aeiou'.includes(w[i + 1]));
  return false;
};

/** Vowel groups (syllable nuclei) as [start, end) ranges, silent endings removed. */
function nuclei(w: string): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  let i = 0;
  while (i < w.length) {
    if (isVowelAt(w, i)) {
      let j = i;
      while (j < w.length && isVowelAt(w, j)) j++;
      out.push([i, j]);
      i = j;
    } else i++;
  }
  if (out.length > 1) {
    const [s, e] = out[out.length - 1];
    const prev = w[s - 1] ?? '';
    const isSingleE = w[s] === 'e' && e - s === 1;
    if (isSingleE && e === w.length) {
      // silent final e, except consonant + "le" (ta-ble)
      if (!(prev === 'l' && s >= 2 && !isVowelAt(w, s - 2))) out.pop();
    } else if (isSingleE && e === w.length - 1) {
      const last = w[w.length - 1];
      if (last === 'd' && prev !== 't' && prev !== 'd') out.pop();
      else if (last === 's' && !'sxzcg'.includes(prev) && !(prev === 'h' && 'sc'.includes(w[s - 2] ?? ''))) out.pop();
    }
  }
  return out;
}

const DIGRAPHS = new Set(['th', 'ch', 'sh', 'ph', 'wh', 'ck', 'gh', 'ng']);
const BLENDS = new Set(['bl', 'br', 'cl', 'cr', 'dr', 'fl', 'fr', 'gl', 'gr', 'pl', 'pr', 'tr', 'sc', 'sk', 'sl', 'sm', 'sn', 'sp', 'st', 'sw']);

/** Letter offsets (exclusive ends) where syllables break inside a purely alphabetic word. */
function syllableBreaks(word: string): number[] {
  const w = word.toLowerCase();
  const ns = nuclei(w);
  if (w.length <= 3 || ns.length <= 1) return [];
  const breaks: number[] = [];
  for (let k = 0; k < ns.length - 1; k++) {
    const vEnd = ns[k][1];
    const nextStart = ns[k + 1][0];
    const gap = nextStart - vEnd;
    let at: number;
    if (gap <= 0) at = vEnd;
    else if (gap === 1) at = vEnd; // V-CV
    else {
      const tail2 = w.slice(nextStart - 2, nextStart);
      const tail3 = w.slice(nextStart - 3, nextStart);
      if (gap === 2 && (DIGRAPHS.has(tail2) || BLENDS.has(tail2))) at = vEnd;
      else if (gap >= 3 && (DIGRAPHS.has(tail2) || BLENDS.has(tail2))) at = nextStart - 2;
      else if (gap >= 3 && tail3 === 'str') at = nextStart - 3;
      else at = vEnd + 1; // VC-CV
    }
    if (at > 0 && at < w.length && !breaks.includes(at)) breaks.push(at);
  }
  return breaks;
}

/** Splits a word into syllable chunks. Non-alphabetic tokens are returned untouched. */
export function syllabify(word: string): string[] {
  if (!word || !/^[A-Za-z]+$/.test(word)) return word ? [word] : [];
  const breaks = syllableBreaks(word);
  const parts: string[] = [];
  let prev = 0;
  for (const b of breaks) {
    parts.push(word.slice(prev, b));
    prev = b;
  }
  parts.push(word.slice(prev));
  return parts;
}

/** Heuristic syllable count (>= 1 for any word that contains a letter). */
export function countSyllables(word: string): number {
  const letters = (word || '').replace(/[^A-Za-z]/g, '');
  if (!letters) return 0;
  return Math.max(1, syllabify(letters).length);
}

const WORD_RE = /[A-Za-z]+(?:['’][A-Za-z]+)?/g;

/** Replaces every word with hyphen-free "syl·la·ble" chunks using a middle dot. */
export function syllableChunkedText(text: string, sep = '·'): string {
  if (!text) return '';
  return text.replace(WORD_RE, (w) => syllabify(w).join(sep));
}

/** Number of leading letters to emphasise for Bionic Reading. */
export function fixationLength(wordLength: number, ratio = 0.45): number {
  if (wordLength <= 0) return 0;
  return clamp(Math.ceil(wordLength * clamp(ratio, 0.1, 0.9)), 1, wordLength);
}

export interface WordPiece {
  text: string;
  strong: boolean;
  /** a syllable boundary follows this piece */
  sepAfter: boolean;
}

export interface RenderWordOptions {
  bionic: boolean;
  syllables: boolean;
  ratio?: number;
}

/** Splits one word into styled pieces (bold fixation + syllable boundaries). */
export function renderWord(word: string, opts: RenderWordOptions): WordPiece[] {
  if (!word) return [];
  const alpha = /^[A-Za-z]+$/.test(word);
  const fix = opts.bionic ? fixationLength(word.length, opts.ratio) : 0;
  const breaks = new Set(opts.syllables && alpha ? syllableBreaks(word) : []);
  const pieces: WordPiece[] = [];
  let buf = '';
  let bufStrong = fix > 0;
  for (let i = 0; i < word.length; i++) {
    const strong = i < fix;
    if (buf && strong !== bufStrong) {
      pieces.push({ text: buf, strong: bufStrong, sepAfter: false });
      buf = '';
    }
    bufStrong = strong;
    buf += word[i];
    if (breaks.has(i + 1)) {
      pieces.push({ text: buf, strong: bufStrong, sepAfter: true });
      buf = '';
    }
  }
  if (buf) pieces.push({ text: buf, strong: bufStrong, sepAfter: false });
  return pieces;
}

export interface TextToken {
  kind: 'word' | 'other';
  text: string;
  pieces?: WordPiece[];
}

/** Tokenises a text run into words (with styled pieces) and everything else. */
export function transformText(text: string, opts: RenderWordOptions): TextToken[] {
  const tokens: TextToken[] = [];
  if (!text) return tokens;
  let last = 0;
  for (const m of text.matchAll(WORD_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) tokens.push({ kind: 'other', text: text.slice(last, idx) });
    tokens.push({ kind: 'word', text: m[0], pieces: renderWord(m[0], opts) });
    last = idx + m[0].length;
  }
  if (last < text.length) tokens.push({ kind: 'other', text: text.slice(last) });
  return tokens;
}

export const escapeHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** Bionic Reading as safe HTML: <b>fix</b>ation weighted words. */
export function bionicHtml(text: string, ratio = 0.45, syllables = false, bold = true): string {
  return transformText(text, { bionic: bold, syllables, ratio })
    .map((t) => {
      if (t.kind === 'other' || !t.pieces) return escapeHtml(t.text);
      return t.pieces
        .map((p) => (p.strong ? `<b>${escapeHtml(p.text)}</b>` : escapeHtml(p.text)) + (p.sepAfter ? '<span aria-hidden="true">·</span>' : ''))
        .join('');
    })
    .join('');
}

/* ------------------------------------------------------------------ */
/* 2. Readability & cognitive load                                     */
/* ------------------------------------------------------------------ */

const ABBREVIATIONS = /\b(e\.g|i\.e|etc|vs|Dr|Mr|Mrs|Ms|Prof|Fig|Eq|et al|approx|cf|No)\./g;
const DOT = '\uE002';

/** Splits text into sentences (paragraph-aware, abbreviation-safe, math-safe). */
export function splitSentences(text: string): string[] {
  if (!text || !text.trim()) return [];
  const { text: safe, restore } = protectMath(text);
  const out: string[] = [];
  for (const para of safe.split(/\n+/)) {
    const p = para.trim().replace(ABBREVIATIONS, (m) => m.replace(/\./g, DOT));
    if (!p) continue;
    const parts = p.split(/(?<=[.!?]["”')\]]?)\s+(?=["“'(\[A-Z0-9\uE000])/);
    for (const part of parts) {
      const s = restore(part.replace(new RegExp(DOT, 'g'), '.')).trim();
      if (s) out.push(s);
    }
  }
  return out;
}

const countWordsIn = (s: string): number => (s.match(/[A-Za-z0-9\uE000][A-Za-z0-9'’\-\uE000\uE001]*/g) ?? []).length;

export type LoadBand = 'Low' | 'Moderate' | 'High';
export type DensityLevel = 'easy' | 'medium' | 'dense';

export interface SentenceInfo {
  text: string;
  words: number;
  syllables: number;
  cognitiveLoad: number;
  level: DensityLevel;
}

export interface ReadabilityReport {
  sentences: number;
  words: number;
  syllables: number;
  formulas: number;
  avgWordsPerSentence: number;
  avgSyllablesPerWord: number;
  complexWordRatio: number;
  /** Flesch-Kincaid grade level, clamped 0-20 */
  fkGrade: number;
  /** Flesch reading ease, clamped 0-100 (higher = easier) */
  readingEase: number;
  /** 0-100 composite (higher = heavier) */
  cognitiveLoad: number;
  loadBand: LoadBand;
  breakdown: SentenceInfo[];
}

export const loadBand = (score: number): LoadBand => (score < 35 ? 'Low' : score < 60 ? 'Moderate' : 'High');
const densityLevel = (words: number): DensityLevel => (words <= 14 ? 'easy' : words <= 20 ? 'medium' : 'dense');

interface RawStats {
  sentences: number;
  words: number;
  syllables: number;
  complex: number;
  clauseMarks: number;
  formulas: number;
}

function rawStats(sentences: string[]): RawStats {
  const st: RawStats = { sentences: sentences.length, words: 0, syllables: 0, complex: 0, clauseMarks: 0, formulas: 0 };
  for (const s of sentences) {
    const formulaCount = (s.match(new RegExp(PH_OPEN, 'g'))?.length ?? 0) + splitMath(s).filter((x) => x.type === 'math').length;
    st.formulas += formulaCount;
    const plain = splitMath(s)
      .map((x) => (x.type === 'text' ? x.value : ' formula '))
      .join('')
      .replace(new RegExp(`${PH_OPEN}\\d+${PH_CLOSE}`, 'g'), ' formula ');
    for (const w of plain.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []) {
      st.words++;
      const syl = /[A-Za-z]/.test(w) ? countSyllables(w) : 1;
      st.syllables += syl;
      if (syl >= 3) st.complex++;
    }
    st.clauseMarks += (plain.match(/[,;:()—–]/g) ?? []).length;
  }
  return st;
}

function scoreFromStats(st: RawStats): Omit<ReadabilityReport, 'breakdown'> {
  if (st.sentences === 0 || st.words === 0) {
    return {
      sentences: st.sentences, words: 0, syllables: 0, formulas: st.formulas, avgWordsPerSentence: 0, avgSyllablesPerWord: 0,
      complexWordRatio: 0, fkGrade: 0, readingEase: 0, cognitiveLoad: 0, loadBand: 'Low',
    };
  }
  const wps = st.words / st.sentences;
  const spw = st.syllables / st.words;
  const complexRatio = st.complex / st.words;
  const fk = clamp(0.39 * wps + 11.8 * spw - 15.59, 0, 20);
  const ease = clamp(206.835 - 1.015 * wps - 84.6 * spw, 0, 100);
  // Cognitive load: weighted blend of working-memory pressure signals.
  const load =
    100 *
    (0.35 * clamp((wps - 8) / 24, 0, 1) + // long sentences overload working memory
      0.25 * clamp(complexRatio / 0.3, 0, 1) + // multi-syllable jargon
      0.2 * clamp((spw - 1.2) / 1.0, 0, 1) + // word length
      0.1 * clamp(st.clauseMarks / st.sentences / 6, 0, 1) + // nested clauses
      0.1 * clamp(st.formulas / st.words / 0.08, 0, 1)); // symbol density
  const cl = Math.round(clamp(load, 0, 100));
  return {
    sentences: st.sentences, words: st.words, syllables: st.syllables, formulas: st.formulas,
    avgWordsPerSentence: round(wps), avgSyllablesPerWord: round(spw, 2), complexWordRatio: round(complexRatio, 3),
    fkGrade: round(fk), readingEase: round(ease), cognitiveLoad: cl, loadBand: loadBand(cl),
  };
}

/** Analyses an explicit list of sentences / reading chunks. */
export function analyzeSentences(sentences: string[]): ReadabilityReport {
  const clean = sentences.map((s) => s.trim()).filter(Boolean);
  const report = scoreFromStats(rawStats(clean));
  const breakdown: SentenceInfo[] = clean.map((s) => {
    const one = scoreFromStats(rawStats([s]));
    return { text: s, words: one.words, syllables: one.syllables, cognitiveLoad: one.cognitiveLoad, level: densityLevel(one.words) };
  });
  return { ...report, breakdown };
}

/** Full readability analysis of free text (empty / malformed input is safe). */
export function analyzeReadability(text: string): ReadabilityReport {
  return analyzeSentences(splitSentences(text ?? ''));
}

export interface ReadingChunk {
  text: string;
  paragraph: number;
}

const CLAUSE_BREAK = /(?<=[;:—])\s+|(?<=,)\s+(?=(?:and|but|or|so|which|who|whose|because|while|whereas|although|since|when|where|if|then|thus|hence|so that)\b)|\s+(?=(?:which|because|whereas|although|so that|while|whenever|unless)\b)/;

function chunkSentence(sentence: string, maxWords: number): string[] {
  if (countWordsIn(sentence) <= maxWords) return [sentence];
  const pieces = sentence.split(CLAUSE_BREAK).map((p) => p.trim()).filter(Boolean);
  const merged: string[] = [];
  let cur = '';
  for (const p of pieces) {
    const candidate = cur ? `${cur} ${p}` : p;
    if (!cur || countWordsIn(candidate) <= maxWords) cur = candidate;
    else {
      merged.push(cur);
      cur = p;
    }
  }
  if (cur) merged.push(cur);
  // fold tiny fragments into a neighbour so lines never become confetti
  const folded: string[] = [];
  for (const m of merged) {
    if (folded.length && countWordsIn(m) < 4) folded[folded.length - 1] += ` ${m}`;
    else folded.push(m);
  }
  // last resort: hard-wrap very long clauses on word boundaries
  const out: string[] = [];
  for (const f of folded) {
    const words = f.split(/\s+/);
    if (words.length <= maxWords * 1.6) out.push(f);
    else for (let i = 0; i < words.length; i += maxWords) out.push(words.slice(i, i + maxWords).join(' '));
  }
  return out;
}

/** Re-flows dense prose into short, one-idea reading chunks. Formulas are never split. */
export function adaptText(text: string, maxWords = 14): ReadingChunk[] {
  if (!text || !text.trim()) return [];
  const limit = clamp(Math.round(maxWords), 6, 40);
  const chunks: ReadingChunk[] = [];
  text.split(/\n\s*\n/).forEach((para, pi) => {
    const { text: safe, restore } = protectMath(para.replace(/\s*\n\s*/g, ' '));
    for (const sentence of splitSentences(safe)) {
      for (const c of chunkSentence(sentence, limit)) chunks.push({ text: restore(c).trim(), paragraph: pi });
    }
  });
  return chunks.filter((c) => c.text.length > 0);
}

/* ------------------------------------------------------------------ */
/* 3. LaTeX / math -> spoken English                                   */
/* ------------------------------------------------------------------ */

type TokType = 'cmd' | 'num' | 'ch' | 'lb' | 'rb' | 'sup' | 'sub';
interface Tok {
  t: TokType;
  v: string;
}

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) i++;
    else if (c === '\\') {
      const m = /^\\([A-Za-z]+)/.exec(src.slice(i));
      if (m) {
        toks.push({ t: 'cmd', v: m[1] });
        i += m[0].length;
      } else {
        if (i + 1 < src.length) toks.push({ t: 'cmd', v: src[i + 1] });
        i += 2;
      }
    } else if (/[0-9]/.test(c)) {
      const m = /^[0-9]+(?:\.[0-9]+)?/.exec(src.slice(i)) as RegExpExecArray;
      toks.push({ t: 'num', v: m[0] });
      i += m[0].length;
    } else if (c === '{') (toks.push({ t: 'lb', v: c }), i++);
    else if (c === '}') (toks.push({ t: 'rb', v: c }), i++);
    else if (c === '^') (toks.push({ t: 'sup', v: c }), i++);
    else if (c === '_') (toks.push({ t: 'sub', v: c }), i++);
    else (toks.push({ t: 'ch', v: c }), i++);
  }
  return toks;
}

const NUM_WORDS = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];
const DENOMS: Record<number, [string, string]> = {
  2: ['half', 'halves'], 3: ['third', 'thirds'], 4: ['fourth', 'fourths'], 5: ['fifth', 'fifths'], 6: ['sixth', 'sixths'],
  7: ['seventh', 'sevenths'], 8: ['eighth', 'eighths'], 9: ['ninth', 'ninths'], 10: ['tenth', 'tenths'],
};

const GREEK: Record<string, string> = {
  alpha: 'alpha', beta: 'beta', gamma: 'gamma', delta: 'delta', epsilon: 'epsilon', varepsilon: 'epsilon', zeta: 'zeta',
  eta: 'eta', theta: 'theta', vartheta: 'theta', iota: 'iota', kappa: 'kappa', lambda: 'lambda', mu: 'mu', nu: 'nu', xi: 'ksi',
  pi: 'pi', rho: 'rho', sigma: 'sigma', tau: 'tau', upsilon: 'upsilon', phi: 'phi', varphi: 'phi', chi: 'chi', psi: 'psi',
  omega: 'omega', Gamma: 'capital gamma', Delta: 'capital delta', Theta: 'capital theta', Lambda: 'capital lambda',
  Xi: 'capital ksi', Pi: 'capital pi', Sigma: 'capital sigma', Phi: 'capital phi', Psi: 'capital psi', Omega: 'capital omega',
};

const SYMBOLS: Record<string, string> = {
  cdot: 'times', times: 'times', ast: 'times', div: 'divided by', pm: 'plus or minus', mp: 'minus or plus',
  leq: 'is less than or equal to', le: 'is less than or equal to', geq: 'is greater than or equal to', ge: 'is greater than or equal to',
  neq: 'is not equal to', ne: 'is not equal to', approx: 'is approximately equal to', equiv: 'is equivalent to', sim: 'is similar to',
  ll: 'is much less than', gg: 'is much greater than', propto: 'is proportional to',
  to: 'approaches', rightarrow: 'goes to', leftarrow: 'comes from', Rightarrow: 'implies', Leftrightarrow: 'if and only if',
  mapsto: 'maps to', in: 'is an element of', notin: 'is not an element of', subset: 'is a subset of', subseteq: 'is a subset of or equal to',
  cup: 'union', cap: 'intersection', infty: 'infinity', partial: 'partial', nabla: 'del', forall: 'for all', exists: 'there exists',
  ldots: 'and so on', cdots: 'and so on', dots: 'and so on', therefore: 'therefore', degree: 'degrees', circ: 'degrees', angle: 'angle',
  emptyset: 'the empty set', neg: 'not', land: 'and', lor: 'or', hbar: 'h bar', ell: 'script l',
};

const FUNCS: Record<string, string> = {
  sin: 'sine', cos: 'cosine', tan: 'tangent', sec: 'secant', csc: 'cosecant', cot: 'cotangent', arcsin: 'inverse sine',
  arccos: 'inverse cosine', arctan: 'inverse tangent', sinh: 'hyperbolic sine', cosh: 'hyperbolic cosine', tanh: 'hyperbolic tangent',
  log: 'log', ln: 'natural log', exp: 'exponential', min: 'minimum', max: 'maximum', det: 'determinant', deg: 'degree',
  gcd: 'greatest common divisor', lg: 'log base 2',
};

const SPACING = new Set([',', ';', '!', ' ', ':', 'quad', 'qquad', 'displaystyle', 'textstyle', 'limits', 'nolimits', 'left', 'right', 'big', 'Big', 'bigg', 'Bigg', 'mathcal']);
const TEXT_CMDS = new Set(['text', 'mathrm', 'mathbf', 'mathit', 'operatorname', 'textbf', 'textit', 'mathsf', 'mathtt']);
const FUNCTION_LETTERS = /^[fghFGHTOP]$/;
const MAX_DEPTH = 40;
const MAX_LEN = 4000;

interface Arg {
  toks: Tok[];
}

class SpeechParser {
  private pos = 0;
  private integrals = 0;
  private absOpen = false;
  constructor(
    private toks: Tok[],
    private warnings: string[],
    private depth = 0,
  ) {}

  static speak(toks: Tok[], warnings: string[], depth: number): string {
    if (depth > MAX_DEPTH) {
      if (!warnings.includes('Expression is nested too deeply; part of it was skipped.')) warnings.push('Expression is nested too deeply; part of it was skipped.');
      return '';
    }
    return new SpeechParser(toks, warnings, depth).parseSeq(null);
  }

  private sub(toks: Tok[]): string {
    return SpeechParser.speak(toks, this.warnings, this.depth + 1);
  }

  private peek(offset = 0): Tok | undefined {
    return this.toks[this.pos + offset];
  }

  /** Reads one argument: a {group} or a single token. */
  private readArg(): Arg {
    const t = this.peek();
    if (!t) {
      this.warnings.push('Expected an argument but the expression ended.');
      return { toks: [] };
    }
    if (t.t === 'lb') {
      this.pos++;
      const start = this.pos;
      let depth = 1;
      while (this.pos < this.toks.length) {
        const k = this.toks[this.pos];
        if (k.t === 'lb') depth++;
        else if (k.t === 'rb' && --depth === 0) break;
        this.pos++;
      }
      const inner = this.toks.slice(start, this.pos);
      if (depth !== 0) this.warnings.push('Unbalanced braces: a "{" was never closed.');
      else this.pos++; // consume }
      return { toks: inner };
    }
    if (t.t === 'rb') return { toks: [] };
    this.pos++;
    return { toks: [t] };
  }

  private readScripts(): { sub?: Arg; sup?: Arg } {
    const res: { sub?: Arg; sup?: Arg } = {};
    for (let guard = 0; guard < 4; guard++) {
      const t = this.peek();
      if (t?.t === 'sup' && !res.sup) (this.pos++, (res.sup = this.readArg()));
      else if (t?.t === 'sub' && !res.sub) (this.pos++, (res.sub = this.readArg()));
      else break;
    }
    return res;
  }

  private rawText(a: Arg): string {
    return a.toks.map((t) => t.v).join('');
  }

  private wrap(a: Arg, spoken: string, endWord: string): string {
    return a.toks.length <= 1 || spoken.split(' ').length <= 2 ? spoken : `${spoken}, ${endWord}`;
  }

  private exponent(a: Arg): string {
    const s = this.sub(a.toks);
    if (a.toks.length === 1 && a.toks[0].t === 'ch' && (a.toks[0].v === '+' || a.toks[0].v === '-')) return a.toks[0].v === '+' ? 'plus' : 'minus';
    if (s === '2') return 'squared';
    if (s === '3') return 'cubed';
    if (a.toks.length === 1 && a.toks[0].t === 'ch' && a.toks[0].v === '*') return 'star';
    return `to the power of ${this.wrap(a, s, 'end power')}`;
  }

  private fraction(num: Arg, den: Arg): string {
    const rawN = this.rawText(num);
    const rawD = this.rawText(den);
    if (/^d[A-Za-z]$/.test(rawN) && /^d[A-Za-z]$/.test(rawD)) {
      return `the derivative of ${rawN[1]} with respect to ${rawD[1]}`;
    }
    const nt = num.toks;
    const dt = den.toks;
    if (nt[0]?.t === 'cmd' && nt[0].v === 'partial' && dt[0]?.t === 'cmd' && dt[0].v === 'partial' && nt.length === 2 && dt.length === 2) {
      return `the partial derivative of ${this.sub([nt[1]])} with respect to ${this.sub([dt[1]])}`;
    }
    if (nt.length === 1 && dt.length === 1 && nt[0].t === 'num' && dt[0].t === 'num') {
      const n = Number(nt[0].v);
      const d = Number(dt[0].v);
      if (Number.isInteger(n) && Number.isInteger(d) && n >= 1 && n <= 10 && d >= 2 && d <= 10) {
        return `${NUM_WORDS[n]} ${DENOMS[d][n === 1 ? 0 : 1]}`;
      }
    }
    const n = this.sub(nt);
    const d = this.sub(dt);
    const simple = nt.length <= 1 && dt.length <= 1;
    return simple ? `${n} over ${d}` : `the fraction ${n} over ${d}, end fraction`;
  }

  /** Parses tokens until the matching closer (')' or ']' char) or end of input. */
  parseSeq(close: string | null): string {
    const parts: string[] = [];
    let expectOperand = true;
    const push = (s: string, operand: boolean) => {
      if (s) parts.push(s);
      expectOperand = !operand;
    };

    while (this.pos < this.toks.length) {
      const tok = this.toks[this.pos];
      if (close && tok.t === 'ch' && tok.v === close) {
        this.pos++;
        return parts.join(' ');
      }
      this.pos++;

      let text = '';
      let operand = true;

      switch (tok.t) {
        case 'num':
          text = tok.v;
          break;
        case 'rb':
          this.warnings.push('Unbalanced braces: found a "}" with no matching "{".');
          continue;
        case 'lb': {
          this.pos--;
          const a = this.readArg();
          text = this.sub(a.toks);
          break;
        }
        case 'sup':
        case 'sub':
          this.pos--;
          text = '';
          break;
        case 'ch': {
          const c = tok.v;
          if (/[A-Za-z]/.test(c)) {
            const next = this.peek();
            if (c === 'd' && this.integrals > 0 && next && ((next.t === 'ch' && /[A-Za-z]/.test(next.v)) || (next.t === 'cmd' && GREEK[next.v]))) {
              this.pos++;
              this.integrals--;
              text = `, with respect to ${next.t === 'cmd' ? GREEK[next.v] : next.v}`;
              parts.push(text);
              expectOperand = false;
              text = '';
              break;
            }
            text = c;
            if (FUNCTION_LETTERS.test(c) && next?.t === 'ch' && next.v === '(') {
              this.pos++;
              text = `${c} of ${this.parseSeq(')')}`;
            }
          } else if (c === '+') (text = 'plus', (operand = false));
          else if (c === '-' || c === '−') {
            text = expectOperand ? 'negative' : 'minus';
            operand = false;
          } else if (c === '=') (text = 'equals', (operand = false));
          else if (c === '<') (text = 'is less than', (operand = false));
          else if (c === '>') (text = 'is greater than', (operand = false));
          else if (c === '/') (text = 'over', (operand = false));
          else if (c === '*') (text = 'times', (operand = false));
          else if (c === '!') text = 'factorial';
          else if (c === '%') text = 'percent';
          else if (c === "'") text = 'prime';
          else if (c === ',') {
            if (parts.length) parts[parts.length - 1] += ',';
            continue;
          } else if (c === '.' || c === '~' || c === '&') continue;
          else if (c === '|') {
            if (!this.absOpen) (this.absOpen = true, (text = 'the absolute value of'), (operand = false));
            else (this.absOpen = false, (text = 'end absolute value'));
          } else if (c === '(') {
            const inner = this.parseSeq(')');
            text = inner.split(' ').length > 1 && !/^[a-zA-Z0-9]+$/.test(inner) ? `the quantity ${inner}, end quantity` : inner;
            if (inner === '') text = '';
          } else if (c === '[') text = 'open bracket';
          else if (c === ']') text = 'close bracket';
          else if (c === ')') {
            this.warnings.push('Unbalanced parentheses: found a ")" with no matching "(".');
            continue;
          } else text = c;
          break;
        }
        case 'cmd': {
          const name = tok.v;
          if (SPACING.has(name)) continue;
          if (name === 'frac' || name === 'dfrac' || name === 'tfrac') {
            const n = this.readArg();
            const d = this.readArg();
            text = this.fraction(n, d);
          } else if (name === 'binom') {
            const n = this.readArg();
            const k = this.readArg();
            text = `${this.sub(n.toks)} choose ${this.sub(k.toks)}`;
          } else if (name === 'sqrt') {
            let index = '';
            if (this.peek()?.t === 'ch' && this.peek()?.v === '[') {
              this.pos++;
              const st = this.pos;
              while (this.pos < this.toks.length && !(this.toks[this.pos].t === 'ch' && this.toks[this.pos].v === ']')) this.pos++;
              index = this.sub(this.toks.slice(st, this.pos));
              this.pos++;
            }
            const a = this.readArg();
            const body = this.sub(a.toks);
            const label = index === '' || index === '2' ? 'square root' : index === '3' ? 'cube root' : `${index}th root`;
            text = `the ${label} of ${this.wrap(a, body, `end ${label}`)}`;
          } else if (name === 'int' || name === 'iint' || name === 'oint') {
            const sc = this.readScripts();
            const lo = sc.sub ? this.sub(sc.sub.toks) : '';
            const hi = sc.sup ? this.sub(sc.sup.toks) : '';
            const noun = name === 'oint' ? 'the contour integral' : name === 'iint' ? 'the double integral' : 'the integral';
            text = `${noun}${lo && hi ? ` from ${lo} to ${hi}` : lo ? ` over ${lo}` : ''} of`;
            this.integrals++;
            operand = false;
            parts.push(text);
            expectOperand = true;
            continue;
          } else if (name === 'sum' || name === 'prod') {
            const sc = this.readScripts();
            const lo = sc.sub ? this.sub(sc.sub.toks) : '';
            const hi = sc.sup ? this.sub(sc.sup.toks) : '';
            text = `the ${name === 'sum' ? 'sum' : 'product'}${lo && hi ? ` from ${lo} to ${hi}` : lo ? ` over ${lo}` : ''} of`;
            parts.push(text);
            expectOperand = true;
            continue;
          } else if (name === 'lim') {
            const sc = this.readScripts();
            const lo = sc.sub ? this.sub(sc.sub.toks) : '';
            text = `the limit${lo ? ` as ${lo}` : ''} of`;
            parts.push(text);
            expectOperand = true;
            continue;
          } else if (TEXT_CMDS.has(name)) {
            text = this.rawText(this.readArg());
          } else if (name === 'vec' || name === 'overrightarrow') text = `vector ${this.sub(this.readArg().toks)}`;
          else if (name === 'hat') text = `${this.sub(this.readArg().toks)} hat`;
          else if (name === 'bar' || name === 'overline') text = `${this.sub(this.readArg().toks)} bar`;
          else if (name === 'dot') text = `${this.sub(this.readArg().toks)} dot`;
          else if (name === 'lvert' || name === 'rvert') {
            this.absOpen = !this.absOpen;
            text = this.absOpen ? 'the absolute value of' : 'end absolute value';
          } else if (GREEK[name]) text = GREEK[name];
          else if (FUNCS[name]) {
            text = FUNCS[name];
            operand = false;
            if (name === 'log' && this.peek()?.t === 'sub') {
              this.pos++;
              text = `log base ${this.sub(this.readArg().toks)}`;
            }
          } else if (SYMBOLS[name]) {
            text = SYMBOLS[name];
            operand = name === 'infty' || name === 'partial' || name === 'nabla' || name === 'emptyset' || name === 'degree' || name === 'circ' || name === 'ldots' || name === 'cdots' || name === 'dots';
          } else if (name === '{' || name === '}') text = name === '{' ? 'open brace' : 'close brace';
          else if (name === '\\') text = ', next line,';
          else if (name === '%') text = 'percent';
          else if (name === '|') text = 'norm';
          else {
            this.warnings.push(`Unknown LaTeX command "\\${name}" was read aloud as-is.`);
            text = name;
          }
          break;
        }
      }

      // sub/superscripts attached to the atom just read
      const sc = this.readScripts();
      if (sc.sub) {
        const s = this.sub(sc.sub.toks);
        text = `${text} sub ${this.wrap(sc.sub, s, 'end sub')}`.trim();
      }
      if (sc.sup) text = `${text} ${this.exponent(sc.sup)}`.trim();

      push(text, operand);
    }

    if (close) this.warnings.push('Unbalanced parentheses: a "(" was never closed.');
    if (this.absOpen && this.depth === 0) this.warnings.push('An absolute-value bar was never closed.');
    return parts.join(' ');
  }
}

export type MathKind = 'empty' | 'expression' | 'quadratic' | 'quadratic-formula';

export interface MathSpeech {
  speech: string;
  kind: MathKind;
  warnings: string[];
}

function tidy(s: string): string {
  return s
    .replace(/\s+,/g, ',')
    .replace(/,\s*,/g, ',')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.;:])/g, '$1')
    .trim();
}

/**
 * Converts a LaTeX / math expression to a clear spoken English sentence.
 * Never throws: malformed input yields best-effort speech plus warnings.
 */
export function latexToSpeech(latex: string): MathSpeech {
  const warnings: string[] = [];
  let src = (latex ?? '').trim();
  if (!src) return { speech: '', kind: 'empty', warnings: ['Nothing to read: the expression is empty.'] };
  if (src.length > MAX_LEN) {
    warnings.push(`Expression truncated to ${MAX_LEN} characters.`);
    src = src.slice(0, MAX_LEN);
  }
  src = src.replace(/^\$+|\$+$/g, '').trim();
  let speech = '';
  try {
    speech = tidy(SpeechParser.speak(tokenize(src), warnings, 0));
  } catch {
    warnings.push('The expression could not be fully parsed.');
  }
  const compact = src.replace(/\s+/g, '');
  let kind: MathKind = 'expression';
  if (/\\pm/.test(compact) && /\\sqrt\{b\^\{?2\}?-4ac\}/.test(compact)) {
    kind = 'quadratic-formula';
    speech = `The quadratic formula: ${speech}`;
  } else if (/^[^=<>]*[A-Za-z]\^\{?2\}?[^=<>]*=0$/.test(compact) && !/\\int|\\sum|\\lim/.test(compact)) {
    kind = 'quadratic';
    speech = `Quadratic equation: ${speech}`;
  }
  return { speech, kind, warnings: [...new Set(warnings)] };
}

/** Replaces every formula in running text with its spoken form (for TTS). */
export function mathInTextToSpeech(text: string): string {
  if (!text) return '';
  return tidy(
    splitMath(text)
      .map((s) => (s.type === 'text' ? s.value : ` ${latexToSpeech(s.value).speech} `))
      .join(''),
  );
}

/* ------------------------------------------------------------------ */
/* 4. WCAG 2.2 colour maths                                            */
/* ------------------------------------------------------------------ */

export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Parses #rgb / #rrggbb. Returns null for anything malformed. */
export function hexToRgb(hex: string): RGB | null {
  if (typeof hex !== 'string') return null;
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const n = parseInt(h, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

/** WCAG 2.x relative luminance of an sRGB colour (0 = black, 1 = white). */
export function relativeLuminance(rgb: RGB): number {
  const lin = (v: number): number => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(rgb.r) + 0.7152 * lin(rgb.g) + 0.0722 * lin(rgb.b);
}

/** WCAG contrast ratio (1 to 21) between two hex colours. Throws on invalid hex. */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  if (!a || !b) throw new RangeError(`Invalid hex colour: ${!a ? hexA : hexB}`);
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export interface ContrastResult {
  ratio: number;
  /** AA normal text (4.5) */
  aa: boolean;
  /** AA large text (3.0) */
  aaLarge: boolean;
  /** AAA normal text (7.0) */
  aaa: boolean;
  /** AAA large text (4.5) */
  aaaLarge: boolean;
  /** WCAG 2.2 SC 1.4.11 non-text contrast (3.0) */
  nonText: boolean;
  grade: 'AAA' | 'AA' | 'AA Large' | 'Fail';
}

/** Evaluates a foreground/background pair against WCAG 2.2 thresholds. */
export function evaluateContrast(fg: string, bg: string): ContrastResult {
  const raw = contrastRatio(fg, bg);
  const ratio = Math.floor(raw * 100) / 100; // never round a near-miss up into a pass
  const aa = ratio >= 4.5;
  const aaa = ratio >= 7;
  const aaLarge = ratio >= 3;
  return {
    ratio, aa, aaLarge, aaa, aaaLarge: ratio >= 4.5, nonText: aaLarge,
    grade: aaa ? 'AAA' : aa ? 'AA' : aaLarge ? 'AA Large' : 'Fail',
  };
}

export interface Palette {
  id: string;
  name: string;
  description: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  warn: string;
}

export const PALETTES: Palette[] = [
  {
    id: 'cream', name: 'Warm Cream', description: 'Low-glare paper tone that reduces visual stress.',
    bg: '#F8F1DC', surface: '#FFFAEA', text: '#2A2420', muted: '#5A4E44', accent: '#8A3B12', warn: '#B3261E',
  },
  {
    id: 'obsidian', name: 'High-Contrast Obsidian', description: 'Near-black canvas with maximum-contrast type.',
    bg: '#0A0A0F', surface: '#17171F', text: '#F6F6F0', muted: '#C4C4CE', accent: '#FFD23F', warn: '#FF8A80',
  },
  {
    id: 'mint', name: 'Soft Mint', description: 'Calm green wash that softens glare for light sensitivity.',
    bg: '#E4F5EA', surface: '#F4FCF7', text: '#17352A', muted: '#3F5E50', accent: '#0B6B47', warn: '#A4161A',
  },
  {
    id: 'amber', name: 'Dyslexia Amber', description: 'Warm amber backdrop many dyslexic readers find steadier.',
    bg: '#FFE8A3', surface: '#FFF3CC', text: '#2B1B00', muted: '#5C4310', accent: '#7A3E00', warn: '#9B1C1C',
  },
];

export interface PaletteAudit {
  palette: Palette;
  body: ContrastResult;
  muted: ContrastResult;
  accent: ContrastResult;
  surface: ContrastResult;
  warn: ContrastResult;
}

/** Audits every text/background pairing a palette uses. */
export function auditPalette(p: Palette): PaletteAudit {
  return {
    palette: p,
    body: evaluateContrast(p.text, p.bg),
    muted: evaluateContrast(p.muted, p.bg),
    accent: evaluateContrast(p.accent, p.bg),
    surface: evaluateContrast(p.text, p.surface),
    warn: evaluateContrast(p.warn, p.bg),
  };
}
