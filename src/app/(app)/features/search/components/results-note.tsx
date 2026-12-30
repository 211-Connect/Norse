import { Phone } from 'lucide-react';

import { cn } from '@/app/(app)/shared/lib/utils';

import type { V2Changes } from '../v2/v2-contract';
import type { ResultsNote } from '../v2/v2-results';
import { DialButton } from './dial-button';
import { TypedTownLineView } from './typed-town-line';

export const RESULTS_NOTE_BOX = 'bg-muted rounded-lg border p-3 text-sm';

const TEST_ID: Record<Exclude<ResultsNote['kind'], 'town' | 'weak'>, string> = {
  nearby: 'nearby-note',
};

export function ResultsNoteView({
  note,
  savedPlace,
  correction,
  onChange,
}: {
  note: ResultsNote;
  savedPlace?: string | null;
  correction?: string;
  onChange: (changes: V2Changes) => void;
}) {
  if (note.kind === 'town') {
    return (
      <TypedTownLineView
        line={note.line}
        savedPlace={savedPlace}
        correction={correction}
        onChange={onChange}
        className={note.line.kind === 'offer' ? RESULTS_NOTE_BOX : undefined}
      />
    );
  }
  if (note.kind === 'weak') {
    return (
      <div
        role="status"
        className={cn(RESULTS_NOTE_BOX, 'flex items-start gap-2')}
        data-testid="weak-match-note"
      >
        <Phone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <span>
          {note.text}{' '}
          <DialButton
            number={note.number}
            track="line"
            testId="weak-note-call"
            className="font-semibold underline"
          >
            Call {note.number}
          </DialButton>{' '}
          for more help.
        </span>
      </div>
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
