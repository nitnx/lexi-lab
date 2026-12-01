# LexiLab

**Adaptive dyslexia, screen-reader & STEM equation accessibility studio.** Built for AccessED Hacks.

Live demo: https://nitnx.github.io/lexi-lab/ · Source: https://github.com/nitnx/lexi-lab

LexiLab takes dense textbook prose and LaTeX and makes it readable for dyslexic, low-vision, screen-reader and attention-challenged learners. It runs entirely in the browser. There are no accounts, no paid APIs and no data leaves the device.

## Before and after: the education-access story

**Before.** Maya is dyslexic and studies calculus from a free scanned textbook. Each sentence runs 40+ words in 11px justified grey type (about 2.9:1 contrast, which fails WCAG AA). Formulas such as `\int_0^1 2x e^{x^2} dx` are either images or raw LaTeX that her screen reader spells out symbol by symbol: "backslash int underscore zero caret one…". She gives up after a page.

**After.** She pastes the same text into LexiLab. The lesson is re-flowed into short one-idea lines. Bionic fixation and optional syllable chunks (`al·go·rithm`) guide her eye. The palette, typeface (Atkinson Hyperlegible or OpenDyslexic), letter, word and line spacing are hers to set. A line-focus ruler dims everything except the line she is reading. Every formula is announced as plain English ("the integral from 0 to 1 of 2 x e to the power of x squared, with respect to x"), shown as a caption and read aloud by the browser's Web Speech API. A live gauge shows the drop in Flesch-Kincaid grade and cognitive load. She exports the result as an accessible HTML or Markdown study guide and shares it with classmates.

## Features

- **Split before / after learning view** with live line-focus ruler (mouse or ↑ ↓, Enter to read from that line), typeface, size, letter, word and line spacing, and a read-aloud button with pause, stop and speech rate.
- **Bionic Reading and syllable chunking**, both deterministic and combinable.
- **Readability and cognitive load**: Flesch-Kincaid grade, Flesch reading ease, a documented 0-100 cognitive-load composite, and a per-sentence density breakdown. An SVG comparison gauge shows original vs adaptive.
- **Math-to-speech engine** for LaTeX: fractions, exponents, roots, integrals with limits and `dx`, sums, limits, Greek letters, derivatives, inequalities, absolute value, quadratic equations and the quadratic formula. Malformed input returns best-effort speech plus warnings and never throws.
- **WCAG 2.2 contrast math**: relative luminance, contrast ratio, AA / AAA / large-text / non-text results. Four reading palettes are audited in the UI and in tests: Warm Cream, High-Contrast Obsidian, Soft Mint and Dyslexia Amber.
- **3 STEM presets** (Calculus Integration Lesson, Organic Chemistry Lab Safety, CS Algorithms Lecture), custom paste input, and **HTML / Markdown study-guide export** with a formula-to-speech reference table.

A note on the "adaptive" scores: they are computed on the re-flowed reading lines, treating each line as a sentence. They measure how much the chunking reduces sentence-length load. They are not a claim that the vocabulary itself became simpler.

## Run it

```bash
npm install
npm run dev       # local dev server
npm test          # Vitest unit tests
npm run build     # type-check + production build into dist/
npm run preview
```

The app is served from the `/lexi-lab/` base path (see `vite.config.ts`). Engine code lives in `src/engine/accessibility.ts`.

## Limitations

- Syllable splitting and syllable counts are rule-based heuristics for English. They are not a dictionary lookup, so rare words can be split imperfectly.
- The math parser covers common school and undergraduate LaTeX. Unknown commands are read as-is with a warning.
- Voices and read-aloud quality depend on the browser's installed speech voices.

## Open-source credits

- [React](https://react.dev), [Vite](https://vitejs.dev), [Vitest](https://vitest.dev), [TypeScript](https://www.typescriptlang.org)
- [Atkinson Hyperlegible](https://brailleinstitute.org/freefont) by the Braille Institute (OFL), via [Fontsource](https://fontsource.org)
- [OpenDyslexic](https://opendyslexic.org) (OFL), via Fontsource
- Bionic-style fixation weighting is a re-implementation of a publicly described technique. No Bionic Reading® code is used.

## License

MIT, see [LICENSE](LICENSE).
