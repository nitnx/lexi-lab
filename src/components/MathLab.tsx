import { useState } from 'react';
import { latexToSpeech } from '../engine/accessibility';

const EXAMPLES = [
  '\\int_0^1 2x e^{x^2} dx',
  'x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}',
  '|x - 3| < 5',
  '\\lim_{x \\to 0} \\frac{\\sin x}{x} = 1',
  'T(n) \\leq c n \\log n',
  '\\frac{dy}{dx} = 3x^2',
];

interface Props {
  speak: (text: string) => void;
  supported: boolean;
}

export function MathLab({ speak, supported }: Props) {
  const [latex, setLatex] = useState(EXAMPLES[1]);
  const res = latexToSpeech(latex);
  return (
    <section aria-labelledby="math-h" className="card">
      <h2 id="math-h">Math-to-speech lab</h2>
      <p className="muted">Type any LaTeX. LexiLab turns it into plain English for screen readers and text-to-speech, deterministically and offline.</p>
      <label htmlFor="latex-in" className="field-label">LaTeX expression</label>
      <input id="latex-in" className="mono" value={latex} spellCheck={false} onChange={(e) => setLatex(e.target.value)} />
      <div className="chips" role="group" aria-label="Example expressions">
        {EXAMPLES.map((ex) => (
          <button key={ex} type="button" className="chip mono" onClick={() => setLatex(ex)}>{ex}</button>
        ))}
      </div>
      <div className="says-box" aria-live="polite">
        <span className="says-label">Spoken aloud</span>
        <p>{res.speech || <em>Nothing to say yet.</em>}</p>
        {res.warnings.length > 0 && (
          <ul className="warnings">{res.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
        )}
      </div>
      <button type="button" className="btn" disabled={!supported || !res.speech} onClick={() => speak(res.speech)}>
        🔊 Read this equation aloud
      </button>
      {!supported && <p className="muted">Speech synthesis isn’t available in this browser.</p>}
    </section>
  );
}
