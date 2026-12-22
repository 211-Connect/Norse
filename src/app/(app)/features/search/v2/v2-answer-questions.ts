import type { V2Placement, V2Question, V2QuestionType } from './v2-contract';

export type V2AnswerQuestion = Omit<
  V2Question,
  'id' | 'kind' | 'about' | 'type' | 'placement'
> & {
  kind: string;
  about: { code: string; name: string } | null;
  level: number;
};

type AnswerState = { weakMatch: boolean; urgencyInUse: boolean };

const keyKindOf = (
  { kind, about }: V2AnswerQuestion,
  { weakMatch, urgencyInUse }: AnswerState,
): string => {
  if (kind === 'urgency') return urgencyInUse ? 'urgency_confirm' : 'urgency_ask';
  if (kind !== 'narrow') return kind;
  if (about) return 'area';
  return weakMatch ? 'no_match' : 'start';
};

const typeOf = ({ kind, hotlines }: V2AnswerQuestion): V2QuestionType => {
  if (kind === 'emergency' || hotlines?.length) return 'emergency';
  return kind === 'urgency' ? 'urgency' : 'need';
};

const placementOf = (
  type: V2QuestionType,
  { kind, level }: V2AnswerQuestion,
): V2Placement => {
  if (type === 'emergency' && level === 1) return 'popup';
  return kind === 'narrow' && level <= 2 ? 'before_results' : 'with_results';
};

/** The question the pages read, from the `kind`, `about` and `level` of the answer. */
export function pageQuestionOf(
  question: V2AnswerQuestion,
  state: AnswerState,
): Omit<V2Question, 'id'> {
  const { level: _level, ...shown } = question;
  const type = typeOf(question);
  return {
    ...shown,
    kind: keyKindOf(question, state) as V2Question['kind'],
    about: question.about?.code ?? '',
    type,
    placement: placementOf(type, question),
  };
}
