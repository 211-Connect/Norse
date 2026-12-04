export type Answer = {
  label: string;
  add: string[];
  remove?: string[];
  keeps?: number;
  value?: string;
  description?: string;
};

export type Question = {
  id: string;
  type?: string;
  text: string;
  why?: string;
  multi?: boolean;
  answers: Answer[];
};
