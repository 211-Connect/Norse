import { useEffect } from 'react';

export const POINTER_DOWN_EVENTS = ['touchstart', 'mousedown'];

export const POINTER_OR_SCROLL_EVENTS = ['pointerdown', 'wheel', 'touchmove'];

type Options = {
  active?: boolean;
  events?: string[];
  keepSelector?: string;
};

export function listenerOptions(
  events: string[] | undefined,
): AddEventListenerOptions | undefined {
  return events ? { passive: true } : undefined;
}

export function useOnPointerDownOutside(
  ref: React.RefObject<HTMLElement | null>,
  handler: (event: PointerEvent) => void,
  { active = true, events: eventsOption, keepSelector }: Options = {},
) {
  const events = eventsOption ?? POINTER_DOWN_EVENTS;
  const custom = eventsOption !== undefined;
  const eventKey = events.join(',');
  useEffect(() => {
    if (!active) return;
    const names = eventKey.split(',');
    const listener = (event: PointerEvent) => {
      const el = ref?.current;
      if (!el || el.contains(event.target as Node)) return;
      if (!(event.target as Node).isConnected) return;
      if (keepSelector && (event.target as Element).closest?.(keepSelector)) {
        return;
      }
      handler(event);
    };

    for (const name of names) {
      document.addEventListener(
        name,
        listener as EventListener,
        listenerOptions(custom ? events : undefined),
      );
    }
    return () => {
      for (const name of names) {
        document.removeEventListener(name, listener as EventListener);
      }
    };
  }, [ref, handler, active, eventKey, keepSelector, custom]);
}
