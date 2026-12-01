import type { ReadabilityReport } from '../engine/accessibility';

interface GaugeProps {
  id: string;
  title: string;
  unit: string;
  /** values already normalised to 0-100 for drawing */
  beforeNorm: number;
  afterNorm: number;
  beforeLabel: string;
  afterLabel: string;
  higherIsBetter: boolean;
  hint: string;
}

const ARC = 'M 20 110 A 90 90 0 0 1 200 110';
const ARC_INNER = 'M 42 110 A 68 68 0 0 1 178 110';

function Gauge({ id, title, unit, beforeNorm, afterNorm, beforeLabel, afterLabel, higherIsBetter, hint }: GaugeProps) {
  const improved = higherIsBetter ? afterNorm > beforeNorm : afterNorm < beforeNorm;
  const same = Math.round(afterNorm) === Math.round(beforeNorm);
  const verdict = same ? 'unchanged' : improved ? 'improved' : 'worse';
  const desc = `${title}: original ${beforeLabel}, adaptive ${afterLabel} ${unit}. ${verdict}.`;
  return (
    <figure className="gauge" aria-labelledby={`${id}-t`}>
      <svg viewBox="0 0 220 132" role="img" aria-label={desc} className="gauge-svg">
        <path d={ARC} className="g-track" pathLength={100} />
        <path d={ARC_INNER} className="g-track" pathLength={100} />
        <path d={ARC} className="g-before" pathLength={100} strokeDasharray={`${Math.max(0.5, beforeNorm)} 100`} />
        <path d={ARC_INNER} className="g-after" pathLength={100} strokeDasharray={`${Math.max(0.5, afterNorm)} 100`} />
        <text x="110" y="92" textAnchor="middle" className="g-big">{afterLabel}</text>
        <text x="110" y="112" textAnchor="middle" className="g-small">was {beforeLabel}</text>
      </svg>
      <figcaption>
        <strong id={`${id}-t`}>{title}</strong>
        <span className={`verdict ${verdict}`}>{verdict === 'improved' ? '▲ Improved' : verdict === 'worse' ? '▼ Worse' : '● Unchanged'}</span>
        <small>{hint}</small>
      </figcaption>
    </figure>
  );
}

export function GaugePanel({ before, after }: { before: ReadabilityReport; after: ReadabilityReport }) {
  return (
    <section aria-labelledby="gauges-h" className="card">
      <h2 id="gauges-h">Readability &amp; cognitive-load comparison</h2>
      <p className="muted">
        Outer ring <span className="key before-key">original</span> · inner ring <span className="key after-key">adaptive chunks</span>. Longer arcs mean more of the scale.
      </p>
      <div className="gauges">
        <Gauge id="ease" title="Reading ease" unit="out of 100, higher is easier" higherIsBetter
          beforeNorm={before.readingEase} afterNorm={after.readingEase}
          beforeLabel={`${before.readingEase}`} afterLabel={`${after.readingEase}`} hint="Flesch reading ease (0–100)" />
        <Gauge id="grade" title="Grade level" unit="US school grade, lower is easier" higherIsBetter={false}
          beforeNorm={(before.fkGrade / 20) * 100} afterNorm={(after.fkGrade / 20) * 100}
          beforeLabel={`${before.fkGrade}`} afterLabel={`${after.fkGrade}`} hint="Flesch-Kincaid grade (0–20)" />
        <Gauge id="load" title="Cognitive load" unit="out of 100, lower is lighter" higherIsBetter={false}
          beforeNorm={before.cognitiveLoad} afterNorm={after.cognitiveLoad}
          beforeLabel={`${before.cognitiveLoad}`} afterLabel={`${after.cognitiveLoad}`} hint={`${before.loadBand} → ${after.loadBand} load`} />
      </div>
      <table className="stats">
        <caption className="sr-only">Numeric comparison of original and adaptive text</caption>
        <thead>
          <tr><th scope="col">Measure</th><th scope="col">Original</th><th scope="col">Adaptive</th></tr>
        </thead>
        <tbody>
          <tr><th scope="row">Words per sentence</th><td>{before.avgWordsPerSentence}</td><td>{after.avgWordsPerSentence}</td></tr>
          <tr><th scope="row">Syllables per word</th><td>{before.avgSyllablesPerWord}</td><td>{after.avgSyllablesPerWord}</td></tr>
          <tr><th scope="row">Reading lines</th><td>{before.sentences}</td><td>{after.sentences}</td></tr>
          <tr><th scope="row">Formulas</th><td>{before.formulas}</td><td>{after.formulas}</td></tr>
        </tbody>
      </table>
    </section>
  );
}
