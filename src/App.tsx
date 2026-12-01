import { Fragment, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import {
  PALETTES,
  adaptText,
  analyzeReadability,
  analyzeSentences,
  evaluateContrast,
  latexToSpeech,
  mathInTextToSpeech,
  splitMath,
  transformText,
  type ContrastResult,
  type Palette,
} from './engine/accessibility';
import { PRESETS } from './engine/presets';
import { buildHtml, buildMarkdown, type GuideOptions } from './engine/export';
import { GaugePanel } from './components/Gauge';
import { MathLab } from './components/MathLab';
import { useSpeech } from './useSpeech';

interface Settings {
  paletteId: string;
  font: 'atkinson' | 'opendyslexic' | 'serif' | 'system';
  fontSize: number;
  letterSpacing: number;
  wordSpacing: number;
  lineHeight: number;
  maxWords: number;
  rate: number;
  bionic: boolean;
  syllables: boolean;
  ruler: boolean;
  captions: boolean;
}

const DEFAULTS: Settings = {
  paletteId: 'cream', font: 'atkinson', fontSize: 20, letterSpacing: 0.04, wordSpacing: 0.16, lineHeight: 1.9,
  maxWords: 14, rate: 0.9, bionic: true, syllables: false, ruler: true, captions: true,
};

const FONTS: Record<Settings['font'], { label: string; stack: string }> = {
  atkinson: { label: 'Atkinson Hyperlegible', stack: '"Atkinson Hyperlegible", Verdana, sans-serif' },
  opendyslexic: { label: 'OpenDyslexic', stack: '"OpenDyslexic", "Comic Sans MS", sans-serif' },
  serif: { label: 'Classic serif', stack: 'Georgia, "Times New Roman", serif' },
  system: { label: 'System sans', stack: 'system-ui, -apple-system, "Segoe UI", sans-serif' },
};

// The deliberately hostile "textbook" styling used in the Before pane.
const BEFORE_FG = '#8E8E8E';
const BEFORE_BG = '#F0F0F0';

function Badge({ r, label }: { r: ContrastResult; label: string }) {
  return (
    <li className={`badge ${r.aa ? 'pass' : 'fail'}`}>
      <span className="b-label">{label}</span>
      <span className="b-ratio">{r.ratio.toFixed(2)}:1</span>
      <span className="b-grade">{r.grade === 'Fail' ? '✕ Fails AA' : `✓ ${r.grade}`}</span>
      <span className="sr-only">
        {r.aa ? 'passes' : 'fails'} AA, {r.aaa ? 'passes' : 'fails'} AAA
      </span>
    </li>
  );
}

interface RichProps {
  text: string;
  s: Settings;
}

/** Renders text with bionic/syllable styling and accessible, spoken math. */
function RichText({ text, s }: RichProps) {
  const segs = useMemo(() => splitMath(text), [text]);
  return (
    <>
      {segs.map((seg, i) => {
        if (seg.type === 'math') {
          const speech = latexToSpeech(seg.value).speech;
          return (
            <span key={i} className="math" role="math" aria-label={speech}>
              <code aria-hidden="true">{seg.value}</code>
              {s.captions && <span className="says" aria-hidden="true"> ({speech})</span>}
            </span>
          );
        }
        return (
          <Fragment key={i}>
            {transformText(seg.value, { bionic: s.bionic, syllables: s.syllables }).map((t, j) =>
              t.kind === 'other' || !t.pieces ? (
                <Fragment key={j}>{t.text}</Fragment>
              ) : (
                <span key={j} className="word">
                  {t.pieces.map((p, k) => (
                    <Fragment key={k}>
                      {p.strong ? <b>{p.text}</b> : p.text}
                      {p.sepAfter && <span className="sep" aria-hidden="true">·</span>}
                    </Fragment>
                  ))}
                </span>
              ),
            )}
          </Fragment>
        );
      })}
    </>
  );
}

function Slider(props: {
  label: string; value: number; min: number; max: number; step: number; unit?: string; digits?: number;
  onChange: (v: number) => void;
}) {
  const id = useId();
  return (
    <div className="ctl">
      <label htmlFor={id}>{props.label}</label>
      <input id={id} type="range" min={props.min} max={props.max} step={props.step} value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))} />
      <output htmlFor={id}>{props.value.toFixed(props.digits ?? 0)}{props.unit ?? ''}</output>
    </div>
  );
}

function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <div className="toggle">
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <label htmlFor={id}>
        {label}
        {hint && <small>{hint}</small>}
      </label>
    </div>
  );
}

function download(name: string, mime: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: `${mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function App() {
  const [presetId, setPresetId] = useState<string>(PRESETS[0].id);
  const [text, setText] = useState<string>(PRESETS[0].text);
  const [s, setS] = useState<Settings>(DEFAULTS);
  const [focusIdx, setFocusIdx] = useState(0);
  const [status, setStatus] = useState('');
  const speech = useSpeech();
  const listRef = useRef<HTMLOListElement>(null);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));
  const palette: Palette = PALETTES.find((p) => p.id === s.paletteId) ?? PALETTES[0];

  const chunks = useMemo(() => adaptText(text, s.maxWords), [text, s.maxWords]);
  const before = useMemo(() => analyzeReadability(text), [text]);
  const after = useMemo(() => analyzeSentences(chunks.map((c) => c.text)), [chunks]);
  const paragraphs = useMemo(() => text.split(/\n\s*\n/).filter((p) => p.trim()), [text]);
  const preset = PRESETS.find((p) => p.id === presetId);

  const contrast = useMemo(
    () => ({
      body: evaluateContrast(palette.text, palette.bg),
      muted: evaluateContrast(palette.muted, palette.bg),
      accent: evaluateContrast(palette.accent, palette.bg),
      before: evaluateContrast(BEFORE_FG, BEFORE_BG),
    }),
    [palette],
  );

  const activeIdx = speech.activeIndex ?? (s.ruler ? Math.min(focusIdx, Math.max(0, chunks.length - 1)) : null);

  useEffect(() => {
    if (speech.activeIndex !== null) {
      listRef.current?.querySelectorAll('li')[speech.activeIndex]?.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }, [speech.activeIndex]);

  const choosePreset = (id: string) => {
    const p = PRESETS.find((x) => x.id === id);
    if (!p) return;
    speech.stop();
    setPresetId(id);
    setText(p.text);
    setFocusIdx(0);
    setStatus(`Loaded preset: ${p.title}.`);
  };

  const readAloud = (from = 0) => {
    speech.speakAll(chunks.map((c) => mathInTextToSpeech(c.text)), s.rate, from);
    setStatus('Reading aloud.');
  };

  const onKey = (e: KeyboardEvent<HTMLOListElement>) => {
    const last = chunks.length - 1;
    let next = focusIdx;
    if (e.key === 'ArrowDown' || e.key === 'j') next = Math.min(last, focusIdx + 1);
    else if (e.key === 'ArrowUp' || e.key === 'k') next = Math.max(0, focusIdx - 1);
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = last;
    else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      readAloud(focusIdx);
      return;
    } else return;
    e.preventDefault();
    setFocusIdx(next);
    listRef.current?.querySelectorAll('li')[next]?.scrollIntoView({ block: 'nearest' });
  };

  const guideOpts: GuideOptions = {
    title: preset ? `${preset.title}: Accessible Study Guide` : 'Custom Lesson: Accessible Study Guide',
    palette, bionic: s.bionic, syllables: s.syllables, letterSpacing: s.letterSpacing, lineHeight: s.lineHeight,
    fontSize: s.fontSize, maxWords: s.maxWords,
  };
  const slug = (preset?.id ?? 'custom-lesson') + '-study-guide';

  const rootStyle = {
    '--bg': palette.bg, '--surface': palette.surface, '--text': palette.text, '--muted': palette.muted,
    '--accent': palette.accent, '--warn': palette.warn,
    '--read-font': FONTS[s.font].stack, '--read-size': `${s.fontSize}px`, '--read-ls': `${s.letterSpacing}em`,
    '--read-ws': `${s.wordSpacing}em`, '--read-lh': s.lineHeight,
    '--before-fg': BEFORE_FG, '--before-bg': BEFORE_BG,
  } as CSSProperties;

  return (
    <div className={`app theme-${palette.id}`} style={rootStyle}>
      <a className="skip" href="#studio">Skip to the learning view</a>

      <header className="top">
        <div className="brand">
          <svg width="40" height="40" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="var(--text)" />
            <path d="M10 7v18h13" stroke="var(--bg)" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <circle cx="22" cy="10" r="2.6" fill="var(--bg)" />
          </svg>
          <div>
            <h1>LexiLab</h1>
            <p>Dyslexia, screen-reader &amp; STEM equation accessibility studio</p>
          </div>
        </div>
        <fieldset className="palettes">
          <legend>Reading palette</legend>
          {PALETTES.map((p) => (
            <label key={p.id} className={`pal ${p.id === s.paletteId ? 'on' : ''}`} title={p.description}>
              <input type="radio" name="palette" value={p.id} checked={p.id === s.paletteId} onChange={() => set('paletteId', p.id)} />
              <span className="swatch" aria-hidden="true" style={{ background: p.bg, color: p.text, borderColor: p.accent }}>Aa</span>
              <span>{p.name}</span>
            </label>
          ))}
        </fieldset>
      </header>

      <div className="sr-only" role="status" aria-live="polite">{status}</div>

      <main id="studio">
        <section className="card" aria-labelledby="src-h">
          <h2 id="src-h">1 · Choose a lesson</h2>
          <div className="presets" role="radiogroup" aria-label="STEM presets">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" role="radio" aria-checked={p.id === presetId} className={`preset ${p.id === presetId ? 'on' : ''}`} onClick={() => choosePreset(p.id)}>
                <span className="subject">{p.subject}</span>
                <strong>{p.title}</strong>
                <small>{p.blurb}</small>
              </button>
            ))}
          </div>
          <label htmlFor="paste" className="field-label">…or paste your own text <span className="muted">(wrap math in $…$ or $$…$$)</span></label>
          <textarea id="paste" rows={5} value={text} spellCheck={false}
            onChange={(e) => { speech.stop(); setText(e.target.value); setPresetId('custom'); setFocusIdx(0); }} />
          {chunks.length === 0 && <p className="warnings" role="alert">Add some text above to see the adaptive view.</p>}
        </section>

        <section className="card" aria-labelledby="ctl-h">
          <h2 id="ctl-h">2 · Tune the reading experience</h2>
          <div className="ctls">
            <div className="ctl">
              <label htmlFor="font">Typeface</label>
              <select id="font" value={s.font} onChange={(e) => set('font', e.target.value as Settings['font'])}>
                {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
              </select>
            </div>
            <Slider label="Text size" value={s.fontSize} min={16} max={32} step={1} unit="px" onChange={(v) => set('fontSize', v)} />
            <Slider label="Letter spacing" value={s.letterSpacing} min={0} max={0.2} step={0.01} unit="em" digits={2} onChange={(v) => set('letterSpacing', v)} />
            <Slider label="Word spacing" value={s.wordSpacing} min={0} max={0.6} step={0.02} unit="em" digits={2} onChange={(v) => set('wordSpacing', v)} />
            <Slider label="Line spacing" value={s.lineHeight} min={1.3} max={2.8} step={0.1} digits={1} onChange={(v) => set('lineHeight', v)} />
            <Slider label="Words per line" value={s.maxWords} min={8} max={28} step={1} onChange={(v) => set('maxWords', v)} />
            <Slider label="Speech rate" value={s.rate} min={0.5} max={1.5} step={0.1} unit="×" digits={1} onChange={(v) => set('rate', v)} />
          </div>
          <div className="toggles">
            <Toggle label="Bionic reading" hint="bold word beginnings guide the eye" checked={s.bionic} onChange={(v) => set('bionic', v)} />
            <Toggle label="Syllable chunks" hint="ta·ble style breaks" checked={s.syllables} onChange={(v) => set('syllables', v)} />
            <Toggle label="Line-focus ruler" hint="dims every line but one" checked={s.ruler} onChange={(v) => set('ruler', v)} />
            <Toggle label="Spoken-math captions" hint="show what screen readers say" checked={s.captions} onChange={(v) => set('captions', v)} />
          </div>
          <h3 className="mini-h">WCAG 2.2 contrast of this palette</h3>
          <ul className="badges" aria-label="Contrast results for the selected palette">
            <Badge r={contrast.body} label="Body text" />
            <Badge r={contrast.muted} label="Secondary text" />
            <Badge r={contrast.accent} label="Accent / links" />
          </ul>
        </section>

        <section className="card wide" aria-labelledby="split-h">
          <h2 id="split-h">3 · Before vs. after</h2>
          <div className="split">
            <article className="pane before" aria-labelledby="b-h">
              <header>
                <h3 id="b-h"><span aria-hidden="true">✕ </span>Before: typical textbook</h3>
                <ul className="badges small"><Badge r={contrast.before} label="Contrast" /></ul>
              </header>
              <div className="before-body" tabIndex={0} role="region" aria-label="Original dense text, scrollable">
                {paragraphs.map((p, i) => <p key={i}>{p}</p>)}
              </div>
              <footer>Tiny justified type · {before.avgWordsPerSentence} words/sentence · raw LaTeX that screen readers spell out symbol by symbol.</footer>
            </article>

            <article className="pane after" aria-labelledby="a-h">
              <header>
                <h3 id="a-h"><span aria-hidden="true">✓ </span>After: adaptive view</h3>
                <div className="actions">
                  <button type="button" className="btn" disabled={!speech.supported || chunks.length === 0 || speech.state !== 'idle'} onClick={() => readAloud(s.ruler ? focusIdx : 0)}>
                    🔊 Read aloud
                  </button>
                  <button type="button" className="btn ghost" disabled={speech.state === 'idle'} onClick={speech.togglePause}>
                    {speech.state === 'paused' ? '▶ Resume' : '⏸ Pause'}
                  </button>
                  <button type="button" className="btn ghost" disabled={speech.state === 'idle'} onClick={speech.stop}>⏹ Stop</button>
                </div>
              </header>
              {!speech.supported && <p className="muted">Read-aloud needs a browser with the Web Speech API (Chrome, Edge, Safari, Firefox).</p>}
              <p id="ruler-help" className="muted small">
                Focus the text, then use ↑ ↓ to move the line ruler. Enter reads from the highlighted line.
              </p>
              <ol ref={listRef} className={`after-body ${s.ruler ? 'ruler-on' : ''}`} tabIndex={0} aria-describedby="ruler-help"
                aria-label="Adaptive reading view" onKeyDown={onKey}>
                {chunks.map((c, i) => (
                  <li key={i} className={`${i === activeIdx ? 'active' : ''} ${i === 0 || chunks[i - 1].paragraph !== c.paragraph ? 'para-start' : ''}`}
                    aria-current={i === activeIdx ? 'true' : undefined}
                    onMouseEnter={() => speech.state === 'idle' && setFocusIdx(i)}
                    onClick={() => setFocusIdx(i)}>
                    <RichText text={c.text} s={s} />
                  </li>
                ))}
              </ol>
            </article>
          </div>
        </section>

        <div className="wide">
          <GaugePanel before={before} after={after} />
        </div>

        <MathLab supported={speech.supported} speak={(t) => speech.speakOnce(t, s.rate)} />

        <section className="card" aria-labelledby="exp-h">
          <h2 id="exp-h">4 · Export an accessible study guide</h2>
          <p className="muted">Short lines, your palette and spacing, and every formula with its spoken form. No scripts, no tracking.</p>
          <div className="actions">
            <button type="button" className="btn" disabled={chunks.length === 0} onClick={() => { download(`${slug}.html`, 'text/html', buildHtml(text, guideOpts)); setStatus('HTML study guide downloaded.'); }}>
              ⬇ Download HTML
            </button>
            <button type="button" className="btn" disabled={chunks.length === 0} onClick={() => { download(`${slug}.md`, 'text/markdown', buildMarkdown(text, guideOpts)); setStatus('Markdown study guide downloaded.'); }}>
              ⬇ Download Markdown
            </button>
          </div>
          <h3 className="mini-h">Sentence density</h3>
          <ul className="density" aria-label="Sentence density in the original text">
            {before.breakdown.map((b, i) => (
              <li key={i} className={b.level} title={`${b.words} words, load ${b.cognitiveLoad}`}>
                <span className="sr-only">Sentence {i + 1}: {b.words} words, {b.level}.</span>
                <span className="bar" aria-hidden="true" style={{ width: `${Math.min(100, (b.words / 40) * 100)}%` }} />
              </li>
            ))}
          </ul>
          <p className="muted small">Each bar is one original sentence; long, dark bars are where readers lose the thread.</p>
        </section>
      </main>

      <footer className="foot">
        <p>
          LexiLab runs entirely in your browser: no accounts, no APIs, no data leaves your device. MIT licensed. Built for AccessED Hacks.
        </p>
      </footer>
    </div>
  );
}
