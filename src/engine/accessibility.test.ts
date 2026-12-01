import { describe, expect, it } from 'vitest';
import {
  PALETTES,
  adaptText,
  analyzeReadability,
  analyzeSentences,
  auditPalette,
  bionicHtml,
  contrastRatio,
  countSyllables,
  evaluateContrast,
  extractMath,
  fixationLength,
  hexToRgb,
  latexToSpeech,
  mathInTextToSpeech,
  relativeLuminance,
  renderWord,
  splitMath,
  splitSentences,
  syllabify,
  syllableChunkedText,
} from './accessibility';
import { PRESETS } from './presets';
import { buildHtml, buildMarkdown, type GuideOptions } from './export';

const speech = (l: string): string => latexToSpeech(l).speech;

describe('WCAG 2.2 contrast math', () => {
  it('computes relative luminance extremes', () => {
    expect(relativeLuminance({ r: 0, g: 0, b: 0 })).toBe(0);
    expect(relativeLuminance({ r: 255, g: 255, b: 255 })).toBeCloseTo(1, 10);
  });

  it('gives 21:1 for black on white and 1:1 for identical colours', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
  });

  it('matches the well-known #767676-on-white AA boundary', () => {
    const r = evaluateContrast('#767676', '#FFFFFF');
    expect(r.ratio).toBeCloseTo(4.54, 2);
    expect(r.aa).toBe(true);
    expect(r.aaa).toBe(false);
    expect(evaluateContrast('#000', '#fff').grade).toBe('AAA');
  });

  it('flags failing pairs and never rounds a near-miss into a pass', () => {
    const r = evaluateContrast('#777777', '#FFFFFF');
    expect(r.ratio).toBeLessThan(4.5);
    expect(r.aa).toBe(false);
    expect(r.aaLarge).toBe(true);
    expect(r.grade).toBe('AA Large');
    expect(evaluateContrast('#AAAAAA', '#FFFFFF').grade).toBe('Fail');
  });

  it('every shipped palette passes AA for body, muted, accent and surface text', () => {
    for (const p of PALETTES) {
      const a = auditPalette(p);
      expect(a.body.aa, `${p.name} body`).toBe(true);
      expect(a.muted.aa, `${p.name} muted`).toBe(true);
      expect(a.accent.aa, `${p.name} accent`).toBe(true);
      expect(a.surface.aa, `${p.name} surface`).toBe(true);
      expect(a.warn.nonText, `${p.name} warn`).toBe(true);
    }
    expect(auditPalette(PALETTES.find((p) => p.id === 'obsidian')!).body.aaa).toBe(true);
  });

  it('handles malformed colours safely', () => {
    expect(hexToRgb('#12')).toBeNull();
    expect(hexToRgb('nope')).toBeNull();
    expect(hexToRgb('#abc')).toEqual({ r: 170, g: 187, b: 204 });
    expect(() => contrastRatio('#zzz', '#fff')).toThrow(RangeError);
  });
});

describe('Flesch-Kincaid readability & cognitive load', () => {
  const simple = 'The cat sat on the mat. The dog ran to the park.';
  const dense =
    'Notwithstanding considerable methodological heterogeneity, interdisciplinary investigations demonstrate that environmental contamination substantially exacerbates physiological vulnerability, particularly among institutionalised populations.';

  it('scores simple prose as easy and low load', () => {
    const r = analyzeReadability(simple);
    expect(r.sentences).toBe(2);
    expect(r.fkGrade).toBeLessThan(2);
    expect(r.readingEase).toBeGreaterThan(90);
    expect(r.loadBand).toBe('Low');
  });

  it('scores dense academic prose as hard and high load', () => {
    const r = analyzeReadability(dense);
    expect(r.fkGrade).toBeGreaterThan(18);
    expect(r.cognitiveLoad).toBeGreaterThan(analyzeReadability(simple).cognitiveLoad + 40);
    expect(r.breakdown[0].level).toBe('medium');
    expect(analyzeReadability('Notwithstanding considerable methodological heterogeneity, interdisciplinary investigations demonstrate that environmental contamination substantially exacerbates physiological vulnerability, particularly among institutionalised populations and marginalised communities worldwide.').breakdown[0].level).toBe('dense');
  });

  it('applies the published Flesch-Kincaid formula', () => {
    expect(analyzeReadability('We can see the big dog.').fkGrade).toBe(0);
    const r = analyzeReadability('Plants convert sunlight into chemical energy through photosynthesis.');
    const expected = 0.39 * r.avgWordsPerSentence + 11.8 * r.avgSyllablesPerWord - 15.59;
    expect(r.fkGrade).toBeCloseTo(expected, 0);
  });

  it('returns zeroed, NaN-free reports for empty / whitespace / symbol-only input', () => {
    for (const input of ['', '   \n\t ', '!!! ???', undefined as unknown as string]) {
      const r = analyzeReadability(input);
      expect(Number.isNaN(r.fkGrade)).toBe(false);
      expect(r.cognitiveLoad).toBe(0);
      expect(r.words).toBe(0);
    }
  });

  it('does not split sentences on abbreviations or inside formulas', () => {
    expect(splitSentences('Use e.g. a ruler. Measure 3.5 cm. Done!')).toHaveLength(3);
    expect(splitSentences('Evaluate $x = 1. 5$ now. Then stop.')).toHaveLength(2);
  });

  it('lowers load when long sentences are chunked into one-idea lines', () => {
    const preset = PRESETS[0].text;
    const before = analyzeReadability(preset);
    const after = analyzeSentences(adaptText(preset).map((c) => c.text));
    expect(after.cognitiveLoad).toBeLessThan(before.cognitiveLoad);
    expect(after.avgWordsPerSentence).toBeLessThan(before.avgWordsPerSentence);
    expect(after.readingEase).toBeGreaterThan(before.readingEase);
  });
});

describe('math to speech', () => {
  it('speaks simple and compound fractions', () => {
    expect(speech('\\frac{1}{2}')).toBe('one half');
    expect(speech('\\frac{3}{4}')).toBe('three fourths');
    expect(speech('\\frac{x+1}{y-2}')).toBe('the fraction x plus 1 over y minus 2, end fraction');
  });

  it('speaks exponents, squares, cubes and subscripts', () => {
    expect(speech('x^2')).toBe('x squared');
    expect(speech('y^3')).toBe('y cubed');
    expect(speech('2^{n+1}')).toBe('2 to the power of n plus 1, end power');
    expect(speech('a_1')).toBe('a sub 1');
    expect(speech('H^+')).toBe('H plus');
  });

  it('speaks definite integrals with limits and the differential', () => {
    expect(speech('\\int_0^1 2x e^{x^2} dx')).toBe(
      'the integral from 0 to 1 of 2 x e to the power of x squared, with respect to x',
    );
  });

  it('speaks Greek letters, sums and limits', () => {
    expect(speech('\\alpha + \\beta = \\pi')).toBe('alpha plus beta equals pi');
    expect(speech('\\sum_{i=1}^{n} i')).toBe('the sum from i equals 1 to n of i');
    expect(speech('\\lim_{x \\to \\infty} \\frac{1}{x} = 0')).toBe('the limit as x approaches infinity of 1 over x equals 0');
  });

  it('recognises and announces quadratic equations', () => {
    const q = latexToSpeech('x^2 - 5x + 6 = 0');
    expect(q.kind).toBe('quadratic');
    expect(q.speech).toBe('Quadratic equation: x squared minus 5 x plus 6 equals 0');
    const f = latexToSpeech('x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}');
    expect(f.kind).toBe('quadratic-formula');
    expect(f.speech).toContain('negative b plus or minus the square root of');
    expect(f.speech).toContain('b squared minus 4 a c');
  });

  it('speaks inequalities and absolute value', () => {
    expect(speech('|x - 3| < 5')).toBe('the absolute value of x minus 3 end absolute value is less than 5');
    expect(speech('a \\leq b \\neq c \\geq d')).toBe('a is less than or equal to b is not equal to c is greater than or equal to d');
  });

  it('speaks roots, functions and function application', () => {
    expect(speech('\\sqrt{x}')).toBe('the square root of x');
    expect(speech('\\sqrt[3]{x}')).toBe('the cube root of x');
    expect(speech('\\sin^2 \\theta')).toBe('sine squared theta');
    expect(speech('O(n \\log n)')).toBe('O of n log n');
  });

  it('degrades gracefully on empty and malformed LaTeX (never throws)', () => {
    expect(latexToSpeech('')).toMatchObject({ speech: '', kind: 'empty' });
    expect(latexToSpeech('   ').warnings.length).toBeGreaterThan(0);
    const unbalanced = latexToSpeech('\\frac{1}{2');
    expect(unbalanced.warnings.join(' ')).toMatch(/Unbalanced/);
    expect(unbalanced.speech.length).toBeGreaterThan(0);
    expect(() => latexToSpeech('}}}{{{ ^^^ \\\\ \\unknowncmd ((( )))')).not.toThrow();
    expect(latexToSpeech('\\madeup{3}').warnings.join(' ')).toMatch(/Unknown LaTeX command/);
    expect(() => latexToSpeech('{'.repeat(500) + 'x' + '}'.repeat(500))).not.toThrow();
  });

  it('reads whole passages by swapping formulas for speech', () => {
    expect(mathInTextToSpeech('Solve $x^2 = 4$ for x.')).toBe('Solve x squared equals 4 for x.');
    expect(mathInTextToSpeech('')).toBe('');
    expect(splitMath('a $b$ c $$d$$')).toHaveLength(4);
    expect(extractMath('no math here')).toEqual([]);
  });
});

describe('bionic & syllable transforms', () => {
  it('computes fixation lengths that grow with word length', () => {
    expect(fixationLength(1)).toBe(1);
    expect(fixationLength(4)).toBe(2);
    expect(fixationLength(10)).toBe(5);
    expect(fixationLength(0)).toBe(0);
  });

  it('wraps fixation prefixes in <b> and escapes HTML', () => {
    expect(bionicHtml('Reading is fun')).toBe('<b>Read</b>ing <b>i</b>s <b>fu</b>n');
    expect(bionicHtml('<script>')).toBe('&lt;<b>scr</b>ipt&gt;');
    expect(bionicHtml('')).toBe('');
  });

  it('splits words into sensible syllables', () => {
    expect(syllabify('table')).toEqual(['ta', 'ble']);
    expect(syllabify('algorithm')).toEqual(['al', 'go', 'rithm']);
    expect(syllabify('make')).toEqual(['make']);
    expect(syllabify('cat')).toEqual(['cat']);
    expect(syllabify('')).toEqual([]);
    expect(syllabify('H2O')).toEqual(['H2O']);
  });

  it('counts syllables with silent-e handling', () => {
    expect(countSyllables('make')).toBe(1);
    expect(countSyllables('derivative')).toBe(4);
    expect(countSyllables('the')).toBe(1);
    expect(countSyllables('123')).toBe(0);
  });

  it('chunks running text without altering non-letters', () => {
    expect(syllableChunkedText('Table, 42!')).toBe('Ta·ble, 42!');
    expect(syllableChunkedText('')).toBe('');
  });

  it('combines bionic weighting with syllable boundaries without losing letters', () => {
    const pieces = renderWord('algorithm', { bionic: true, syllables: true });
    expect(pieces.map((p) => p.text).join('')).toBe('algorithm');
    expect(pieces[0].strong).toBe(true);
    expect(pieces.at(-1)!.strong).toBe(false);
    expect(pieces.filter((p) => p.sepAfter)).toHaveLength(2);
  });
});

describe('adaptive chunking & study guide export', () => {
  it('keeps every formula intact when re-flowing text', () => {
    for (const p of PRESETS) {
      const joined = adaptText(p.text).map((c) => c.text).join(' ');
      for (const f of extractMath(p.text)) expect(joined).toContain(f);
    }
  });

  it('returns no chunks for empty input', () => {
    expect(adaptText('')).toEqual([]);
    expect(adaptText('  \n\n ')).toEqual([]);
  });

  const opts: GuideOptions = {
    title: 'Unsafe <b>title</b>', palette: PALETTES[0], bionic: true, syllables: false,
    letterSpacing: 0.05, lineHeight: 1.8, fontSize: 18, maxWords: 14,
  };

  it('exports escaped, accessible HTML with spoken math labels', () => {
    const html = buildHtml('Solve $x^2 = 4$ today. <img src=x onerror=alert(1)>', opts);
    expect(html).toContain('<html lang="en">');
    expect(html).toContain('aria-label="x squared equals 4"');
    expect(html).not.toContain('<img');
    expect(html).toContain('Unsafe &lt;b&gt;title&lt;/b&gt;');
  });

  it('exports Markdown with a readability table and formula reference', () => {
    const md = buildMarkdown(PRESETS[2].text, opts);
    expect(md).toContain('| Cognitive load (0-100) |');
    expect(md).toContain('Formula reference');
    expect(md).toContain('O of n log n');
  });
});
