import { useEffect, useRef, useState } from 'react';

export const REST_MS = 500;

/**
 * The value once the pointer has rested: a move of the pointer or a new value
 * restarts the wait, and nothing counts while the person wheels or swipes.
 */
export function useRestedValue<T>(value: T): T {
  const [rested, setRested] = useState(value);
  const latest = useRef(value);
  const timer = useRef<number>(undefined);
  const scrolling = useRef(false);
  const restart = useRef(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      timer.current = undefined;
      setRested(() => latest.current);
    }, REST_MS);
  });

  useEffect(() => {
    latest.current = value;
    if (!scrolling.current) restart.current();
  }, [value]);

  useEffect(() => {
    const cancel = () => {
      window.clearTimeout(timer.current);
      timer.current = undefined;
    };
    const onUserScroll = () => {
      scrolling.current = true;
      cancel();
    };
    const onPointer = () => {
      scrolling.current = false;
      restart.current();
    };
    const onScroll = () => {
      if (timer.current !== undefined) restart.current();
    };
    const listened = [
      ['wheel', onUserScroll],
      ['touchmove', onUserScroll],
      ['pointermove', onPointer],
      ['focusin', onPointer],
      ['scroll', onScroll],
    ] as const;
    const options = { capture: true, passive: true };
    for (const [name, listener] of listened) {
      window.addEventListener(name, listener, options);
    }
    return () => {
      cancel();
      for (const [name, listener] of listened) {
        window.removeEventListener(name, listener, options);
      }
    };
  }, []);

  return rested;
}
