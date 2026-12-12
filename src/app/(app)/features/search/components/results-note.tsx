import type { V2Changes } from '../v2/v2-contract';
import type { ResultsNote } from '../v2/v2-results';
import { TypedTownLineView } from './typed-town-line';

export const RESULTS_NOTE_BOX = 'bg-muted rounded-lg border p-3 text-sm';

const TEST_ID: Record<Exclude<ResultsNote['kind'], 'town'>, string> = {
  weak: 'weak-match-note',
  nearby: 'nearby-note',
  area: 'resolved-location',
};

export function ResultsNoteView({
  note,
  savedPlace,
  onChange,
}: {
  note: ResultsNote;
  savedPlace?: string | null;
  onChange: (changes: V2Changes) => void;
}) {
  if (note.kind === 'town') {
    return (
      <TypedTownLineView
        line={note.line}
        savedPlace={savedPlace}
        onChange={onChange}
        className={RESULTS_NOTE_BOX}
      />
    );
  }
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
