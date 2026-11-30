"use client";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Drives the Hear ▸ Understand ▸ Act ▸ Speak strip for the typed path (no voice).
 * run(fn): Understand while the request starts, Act while it is in flight, Speak briefly after it returns.
 * stage is -1 (idle) or 0..3.
 */
export function useTypedStage() {
  const [stage, setStage] = useState(-1);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  const clear = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
  };
  useEffect(() => clear, []);

  const run = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    clear();
    setStage(1);
    timers.current.push(setTimeout(() => setStage((s) => (s === 1 ? 2 : s)), 350));
    try {
      return await fn();
    } finally {
      clear();
      setStage(3);
      timers.current.push(setTimeout(() => setStage(-1), 1400));
    }
  }, []);

  return { stage, run };
}
