import initTranslations from '@/app/(app)/shared/i18n/i18n';

export type SavedSectionKind = 'query' | 'list';

export async function savedSectionHeading(
  kind: SavedSectionKind,
  language: string,
): Promise<string> {
  const { t } = await initTranslations(
    language,
    ['common'],
    [language, 'en'],
    'en',
  );
  const action = kind === 'query' ? 'save_query' : 'save_list';

  return t(`printable_directories.${action}.default_heading`);
}
