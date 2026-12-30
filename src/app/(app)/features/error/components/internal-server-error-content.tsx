'use client';

import Image from 'next/image';
import { useTranslation } from 'react-i18next';

import { Link } from '@/app/(app)/shared/components/link';
import { buttonVariants } from '@/app/(app)/shared/components/ui/button';
import { getImageUrl } from '@/app/(app)/shared/utils/getImageUrl';
import fallbackText from '../../../../../../public/locales/en/page-500.json';

export function InternalServerErrorContent() {
  const { t } = useTranslation('page-500');

  return (
    <div className="flex flex-1">
      <div className="relative flex min-h-[calc(100vh-196px)] flex-1 flex-col">
        <Image
          fill
          src={getImageUrl('undraw_500.svg')}
          alt="Illustration of an internal server error"
          style={{ objectFit: 'contain', zIndex: -1, objectPosition: 'center' }}
        />

        <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-black/60 text-white">
          <h1 className="text-4xl font-bold">
            {t('title', fallbackText.title)}
          </h1>

          <p className="text-lg font-semibold">
            {t('description', fallbackText.description)}
          </p>

          <Link className={buttonVariants({ variant: 'default' })} href="/">
            {t('back_to_home', fallbackText.back_to_home)}
          </Link>
        </div>
      </div>
    </div>
  );
}
