'use client';

import Link, { LinkProps as NextLinkProps } from 'next/link';
import { Ref, useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import { isValidLocale } from '@/payload/i18n/locales';

import { useAppConfig } from '../hooks/use-app-config';

export interface LinkProps extends NextLinkProps {
  children?: React.ReactNode;
  className?: string;
  target?: string;
  ref?: Ref<HTMLAnchorElement>;
}

export const LocalizedLink = (props: LinkProps) => {
  const appConfig = useAppConfig();
  const { i18n } = useTranslation();

  const currentLanguage = useMemo(() => i18n.language, [i18n.language]);

  let href = props.href?.toString() || '';

  // An href that already names a locale (built from usePathname(), or a CMS link copied from a Spanish page)
  // is left as it is: prefixing it again gives /es/es/…, which 404s. Any locale Norse knows counts, not only the
  // tenant's, the same list the proxy's repeated-locale redirect uses (docs/locale-routing.md).
  const firstSegment = href.split(/[/?#]/)[1];
  const alreadyLocalized = isValidLocale(firstSegment);

  if (
    currentLanguage &&
    currentLanguage !== appConfig.i18n.defaultLocale &&
    href.startsWith('/') &&
    !alreadyLocalized
  ) {
    href = `/${currentLanguage}${href}`;
  }

  return <Link {...props} href={href} rel="noopener noreferrer" />;
};
