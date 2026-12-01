import { useCallback, useEffect, useRef, useState } from 'react';

export type SpeechState = 'idle' | 'speaking' | 'paused';

/** Thin wrapper over the browser Web Speech API (speechSynthesis). */
export function useSpeech() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
  const [state, setState] = useState<SpeechState>('idle');
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const runId = useRef(0);

  const stop = useCallback(() => {
    runId.current++;
    if (supported) window.speechSynthesis.cancel();
    setState('idle');
    setActiveIndex(null);
  }, [supported]);

  /** Speaks each line in order, reporting which one is being read. */
  const speakAll = useCallback(
    (lines: string[], rate: number, startAt = 0) => {
      if (!supported) return;
      window.speechSynthesis.cancel();
      const id = ++runId.current;
      const queue = lines.map((text, i) => ({ text, i })).filter((l) => l.i >= startAt && l.text.trim());
      if (!queue.length) return;
      setState('speaking');
      queue.forEach(({ text, i }, n) => {
        const u = new SpeechSynthesisUtterance(text);
        u.rate = rate;
        u.lang = 'en-US';
        u.onstart = () => runId.current === id && setActiveIndex(i);
        u.onend = () => {
          if (runId.current === id && n === queue.length - 1) {
            setState('idle');
            setActiveIndex(null);
          }
        };
        u.onerror = () => {
          if (runId.current === id && n === queue.length - 1) setState('idle');
        };
        window.speechSynthesis.speak(u);
      });
    },
    [supported],
  );

  const speakOnce = useCallback(
    (text: string, rate: number) => {
      if (!supported || !text.trim()) return;
      window.speechSynthesis.cancel();
      runId.current++;
      setActiveIndex(null);
      const u = new SpeechSynthesisUtterance(text);
      u.rate = rate;
      u.lang = 'en-US';
      window.speechSynthesis.speak(u);
    },
    [supported],
  );

  const togglePause = useCallback(() => {
    if (!supported) return;
    if (state === 'speaking') (window.speechSynthesis.pause(), setState('paused'));
    else if (state === 'paused') (window.speechSynthesis.resume(), setState('speaking'));
  }, [state, supported]);

  useEffect(() => () => {
    if (supported) window.speechSynthesis.cancel();
  }, [supported]);

  return { supported, state, activeIndex, speakAll, speakOnce, stop, togglePause };
}
