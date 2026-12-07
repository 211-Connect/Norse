import type { ResultsNote } from '../v2/v2-results';

export const RESULTS_NOTE_BOX = 'bg-muted rounded-lg border p-3 text-sm';

const TEST_ID: Record<ResultsNote['kind'], string> = {
  weak: 'weak-match-note',
  nearby: 'nearby-note',
  area: 'resolved-location',
};

export function ResultsNoteView({ note }: { note: ResultsNote }) {
  return (
    <p
      role="status"
      className={RESULTS_NOTE_BOX}
      data-testid={TEST_ID[note.kind]}
    >
      {note.text}
    </p>
  );
}
