import { isNonEmergencyUrgency } from './v2-contract';

export const URGENCY_MARKS_KEY = 'norse-v2-urgency';
const MAX_MARKS = 50;

const memory = new Set<string>();
const listeners = new Set<() => void>();

function markOf(query: string, urgency: string): string {
  let hash = 2166136261;
  for (const char of `${urgency}|${query.trim()}`) {
    hash = Math.imul(hash ^ char.codePointAt(0)!, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function stored(): string[] {
  try {
    const raw: unknown = JSON.parse(
      window.sessionStorage.getItem(URGENCY_MARKS_KEY) ?? '[]',
    );
    return Array.isArray(raw) ? (raw as string[]) : [];
  } catch {
    return [];
  }
}

export function rememberUrgencyAnsweredHere(
  query: string,
  urgency: string,
): void {
  const mark = markOf(query, urgency);
  memory.add(mark);
  try {
    window.sessionStorage.setItem(
      URGENCY_MARKS_KEY,
      JSON.stringify(
        [...stored().filter((m) => m !== mark), mark].slice(-MAX_MARKS),
      ),
    );
  } catch {}
  listeners.forEach((listener) => listener());
}

export function isUrgencyFromSomeoneElsesLink(
  query: string,
  urgency: string | null | undefined,
): boolean {
  if (!isNonEmergencyUrgency(urgency)) return false;
  const mark = markOf(query, urgency!);
  return !memory.has(mark) && !stored().includes(mark);
}

export function subscribeUrgencyMarks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function clearUrgencyMemory(): void {
  memory.clear();
}
