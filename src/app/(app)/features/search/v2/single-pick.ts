export const PICK_LOCK_MAX_MS = 5000;

export type PickGuard = {
  tryAcquire: () => boolean;
  release: () => void;
  isLocked: () => boolean;
};

export function createPickGuard(
  now: () => number = Date.now,
  maxMs: number = PICK_LOCK_MAX_MS,
): PickGuard {
  let lockedAt: number | null = null;
  const isLocked = () => lockedAt !== null && now() - lockedAt < maxMs;
  return {
    tryAcquire: () => {
      if (isLocked()) return false;
      lockedAt = now();
      return true;
    },
    release: () => {
      lockedAt = null;
    },
    isLocked,
  };
}
