export const PAGE_SCROLLS_QUERY = '(max-width: 1023.98px)';
export const UPRIGHT_TABLET_QUERY =
  '(min-width: 768px) and (max-width: 1023.98px)';
export const SIDEWAYS_TABLET_QUERY =
  '(min-width: 1024px) and (max-width: 1279.98px)';

export const HEADER_SHRINK_VAR = '--header-shrink';
export const HEADER_LEAVING_ATTRIBUTE = 'data-header-leaving';

export const headerShrinkFor = (
  listScroll: number,
  headerHeight: number,
  inOneStep: boolean,
) => {
  const scrolled = Math.min(Math.max(listScroll, 0), headerHeight);
  if (!inOneStep) return scrolled;
  return scrolled === headerHeight ? headerHeight : 0;
};

export const headerShrink = () =>
  parseFloat(
    document.documentElement.style.getPropertyValue(HEADER_SHRINK_VAR),
  ) || 0;
