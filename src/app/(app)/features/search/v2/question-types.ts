export type Answer = {
  label: string;
  add: string[];
  remove?: string[];
  keeps?: number;
  value?: string;
  description?: string;
  preselected?: boolean;
};

export type Question = {
  id: string;
  type?: string;
  text: string;
  why?: string;
  multi?: boolean;
  answers: Answer[];
};

export const preselectedLabels = (
  question: Pick<Question, 'answers'> | undefined,
): string[] =>
  (question?.answers ?? []).filter((a) => a.preselected).map((a) => a.label);
