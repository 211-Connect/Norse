/** Lower case without accents, so "Wenatchee" matches "wenat" and "é" "e". */
export const foldText = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
