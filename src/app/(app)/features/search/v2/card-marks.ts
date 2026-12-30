import { atom } from 'jotai';
import { useTranslation } from 'react-i18next';

/** The number and the label the list gives a result. Its card and its map pin's card both show these. */
export type CardMark = { rank?: number; highlight?: { label: string } };

export const cardMarksAtom = atom<ReadonlyMap<string, CardMark>>(new Map());

export function useCrisisHighlight() {
  const { t } = useTranslation('common');
  return { label: t('v2_crisis_support_label', 'Crisis support') };
}
