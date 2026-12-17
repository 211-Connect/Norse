'use client';

import { AlertCircle, CheckCircle2, LoaderCircle } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { I18nextProvider, useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import {
  guideFileName,
  guideToPdfData,
} from '@/app/(app)/features/guides/lib/guide-pdf-data';
import type {
  GuideArea,
  GuideSummary,
} from '@/app/(app)/features/guides/lib/types';
import {
  downloadPdfDocument,
  openPdfDocument,
} from '@/app/(app)/shared/components/directory-print/openPdfDocument';
import { PdfFontProvider } from '@/app/(app)/shared/components/directory-print/pdf-fonts';
import { PDFPrintableDirectory } from '@/app/(app)/shared/components/directory-print/pdf-printable-directory';
import { type PdfDocumentElement } from '@/app/(app)/shared/components/directory-print/print-directory-dialog';
import { createPrintI18nInstance } from '@/app/(app)/shared/components/directory-print/print-i18n';
import { Button } from '@/app/(app)/shared/components/ui/button';
import { Checkbox } from '@/app/(app)/shared/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/app/(app)/shared/components/ui/dialog';
import { Label } from '@/app/(app)/shared/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/app/(app)/shared/components/ui/select';
import { useAppConfig } from '@/app/(app)/shared/hooks/use-app-config';
import { useLocalePrefix } from '@/app/(app)/shared/hooks/use-locale-prefix';
import { getLanguageName } from '@/app/(app)/shared/lib/language-names';
import { withCustomBasePathAppendedToDomain } from '@/app/(app)/shared/lib/utils';
import {
  makeGuide,
  type MadeGuide,
} from '@/app/(app)/shared/serverActions/guides/makeGuide';

/** The visitor's last area, so the next guide starts there. */
const AREA_STORAGE_KEY = 'guide-area';

type Step =
  | { name: 'form' }
  | { name: 'making' }
  | { name: 'done'; guide: MadeGuide; places: number }
  | { name: 'error'; message: string };

type Output = 'download' | 'print';

type GuideDialogProps = {
  guide: GuideSummary | null;
  areas: GuideArea[];
  /** From a share or ready-made link (`?area=`); else the visitor's last area. */
  initialAreaId?: string | null;
  /** The area of the visitor's saved search location, when they chose none here. */
  visitorAreaId?: string | null;
  /** Make and download at once, without the form (a ready-made link). */
  start?: boolean;
  onClose: () => void;
};

function storedAreaId(): string | null {
  try {
    return window.localStorage.getItem(AREA_STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeAreaId(areaId: string) {
  try {
    window.localStorage.setItem(AREA_STORAGE_KEY, areaId);
  } catch {
    // Private mode: the area is just not remembered.
  }
}

/**
 * Choose an area (and, under "Customize", sections and a language), then
 * download or print the guide (docs/guides.md, "Public app").
 */
export function GuideDialog({
  guide,
  areas,
  initialAreaId,
  visitorAreaId,
  start = false,
  onClose,
}: GuideDialogProps) {
  const { t, i18n } = useTranslation('guides');
  const appConfig = useAppConfig();
  const localePrefix = useLocalePrefix();
  const ids = useId();

  const [areaId, setAreaId] = useState('');
  const [customizing, setCustomizing] = useState(false);
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [language, setLanguage] = useState(i18n.language);
  const [step, setStep] = useState<Step>({ name: 'form' });
  /** Counts fresh forms, so a start waits for the render of its own. */
  const [formId, setFormId] = useState(0);
  /** The form a guide opened with `start` made, until it starts. */
  const startPending = useRef<number | null>(null);

  // A fresh form whenever another guide opens.
  useEffect(() => {
    if (!guide) return;
    const known = (id: string | null | undefined) =>
      id && areas.some((area) => area.id === id) ? id : null;
    const firstArea =
      known(initialAreaId) ??
      known(storedAreaId()) ??
      known(visitorAreaId) ??
      (areas.length === 1 ? areas[0].id : '');
    setAreaId(firstArea);
    setCustomizing(false);
    setSectionIds(guide.sections.map((section) => section.id));
    setLanguage(i18n.language);
    setStep({ name: 'form' });
    const next = formId + 1;
    setFormId(next);
    startPending.current = start && firstArea ? next : null;
  }, [guide?.id, start, initialAreaId]);

  // A ready-made link: make it once the fresh form holds its area.
  useEffect(() => {
    if (!guide || startPending.current !== formId) return;
    startPending.current = null;
    void make();
  });

  if (!guide) return null;

  const area = areas.find(({ id }) => id === areaId) ?? null;
  const languages = appConfig.i18n.locales;
  const allSections = sectionIds.length === guide.sections.length;

  const renderPdf = async (made: MadeGuide, output: Output) => {
    const document = (
      <PDFPrintableDirectory
        data={guideToPdfData(made)}
        variant="line-listing"
        fontSizeMode="default"
        currentDomain={withCustomBasePathAppendedToDomain(
          window.location.hostname,
        )}
        currentDate={new Date().toLocaleDateString(language, {
          month: '2-digit',
          day: '2-digit',
          year: 'numeric',
        })}
        brandLogoUrl={appConfig.brand.logoUrl ?? undefined}
      />
    );
    const printI18n = await createPrintI18nInstance(
      language,
      appConfig.i18n.defaultLocale,
    );
    const element: PdfDocumentElement = (
      <PdfFontProvider locale={language}>
        <I18nextProvider i18n={printI18n}>{document}</I18nextProvider>
      </PdfFontProvider>
    );
    if (output === 'print') {
      const result = await openPdfDocument(element);
      if (!result.ok && result.reason === 'popup_blocked') {
        toast.error(t('dialog.popup_blocked'));
      }
      return result.ok || result.reason === 'popup_blocked';
    }
    return (await downloadPdfDocument(element, guideFileName(made))).ok;
  };

  /** Makes the guide and downloads it; Print is offered once it's made. */
  const make = async () => {
    if (!area) {
      setStep({ name: 'error', message: t('dialog.choose_area_first') });
      return;
    }
    if (sectionIds.length === 0) {
      setStep({ name: 'error', message: t('dialog.choose_section') });
      return;
    }
    storeAreaId(area.id);
    setStep({ name: 'making' });

    const result = await makeGuide(
      guide.id,
      area.id,
      language,
      allSections ? undefined : sectionIds,
    );
    if (!result.ok) {
      const key =
        result.error === 'not_found' || result.error === 'invalid_area'
          ? result.error
          : 'error';
      setStep({ name: 'error', message: t(`dialog.${key}`) });
      return;
    }
    const places = result.guide.sections.reduce(
      (sum, section) => sum + section.resources.length,
      0,
    );
    if (places === 0) {
      setStep({
        name: 'error',
        message: t('dialog.empty', { area: area.name }),
      });
      return;
    }
    const ok = await renderPdf(result.guide, 'download');
    setStep(
      ok
        ? { name: 'done', guide: result.guide, places }
        : { name: 'error', message: t('dialog.error') },
    );
  };

  const copyLink = async () => {
    const url = new URL(`${localePrefix}/guides`, window.location.origin);
    url.searchParams.set('guide', String(guide.id));
    if (area) url.searchParams.set('area', area.id);
    try {
      await navigator.clipboard.writeText(url.toString());
      toast.success(t('dialog.link_copied'));
    } catch {
      toast.error(url.toString());
    }
  };

  const toggleSection = (id: string, checked: boolean) =>
    setSectionIds((current) =>
      checked
        ? guide.sections
            .map((section) => section.id)
            .filter(
              (sectionId) => sectionId === id || current.includes(sectionId),
            )
        : current.filter((sectionId) => sectionId !== id),
    );

  const areaLabelId = `${ids}-area`;
  const languageLabelId = `${ids}-language`;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        className="sm:max-w-lg"
        data-testid="guide-dialog"
        aria-busy={step.name === 'making'}
      >
        <DialogHeader>
          <DialogTitle>{guide.name}</DialogTitle>
          {guide.description && (
            <DialogDescription>{guide.description}</DialogDescription>
          )}
        </DialogHeader>

        {step.name === 'making' && (
          <div
            className="flex flex-col items-center gap-2 py-6 text-center"
            role="status"
            data-testid="guide-making"
          >
            <LoaderCircle
              className="text-primary size-8 animate-spin"
              aria-hidden="true"
            />
            <p className="font-semibold">
              {t('dialog.making', { area: area?.name ?? '' })}
            </p>
            <p className="text-muted-foreground text-sm">
              {t('dialog.making_hint')}
            </p>
          </div>
        )}

        {step.name === 'done' && (
          <div
            className="flex flex-col gap-4 py-2"
            role="status"
            data-testid="guide-ready"
            data-places={step.places}
          >
            <p className="flex items-center gap-2 font-semibold">
              <CheckCircle2
                className="size-5 text-green-700"
                aria-hidden="true"
              />
              {t('dialog.ready', { count: step.places })}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                onClick={() => void renderPdf(step.guide, 'download')}
              >
                {t('dialog.download_again')}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => void renderPdf(step.guide, 'print')}
              >
                {t('dialog.print')}
              </Button>
              <Button type="button" variant="outline" onClick={copyLink}>
                {t('dialog.copy_link')}
              </Button>
            </div>
            <Button
              type="button"
              variant="link"
              className="self-start px-0"
              onClick={() => setStep({ name: 'form' })}
            >
              {t('dialog.change')}
            </Button>
          </div>
        )}

        {(step.name === 'form' || step.name === 'error') && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-2">
              <Select
                a11yLabel={
                  <Label htmlFor={areaLabelId} className="font-semibold">
                    {t('dialog.area')}
                  </Label>
                }
                contentId={`${areaLabelId}-content`}
                value={areaId}
                onValueChange={(value) => {
                  setAreaId(value);
                  setStep({ name: 'form' });
                }}
              >
                <SelectTrigger
                  id={areaLabelId}
                  className="w-full"
                  data-testid="guide-area"
                  data-area={areaId ?? ''}
                >
                  <SelectValue placeholder={t('dialog.area_placeholder')}>
                    {area?.name}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent className="max-h-72">
                  {areas.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {customizing && (
              <div className="flex flex-col gap-4 rounded-md border p-4">
                {guide.sections.length > 1 && (
                  <fieldset className="flex flex-col gap-2">
                    <legend className="mb-2 font-semibold">
                      {t('dialog.sections')}
                    </legend>
                    {guide.sections.map((section) => {
                      const id = `${ids}-section-${section.id}`;
                      return (
                        <div
                          key={section.id}
                          className="flex items-center gap-2"
                        >
                          <Checkbox
                            id={id}
                            checked={sectionIds.includes(section.id)}
                            onCheckedChange={(checked) =>
                              toggleSection(section.id, checked === true)
                            }
                          />
                          <Label htmlFor={id} className="font-normal">
                            {section.heading}
                          </Label>
                        </div>
                      );
                    })}
                  </fieldset>
                )}
                {languages.length > 1 && (
                  <div className="flex flex-col gap-2">
                    <Select
                      a11yLabel={
                        <Label
                          htmlFor={languageLabelId}
                          className="font-semibold"
                        >
                          {t('dialog.language')}
                        </Label>
                      }
                      contentId={`${languageLabelId}-content`}
                      value={language}
                      onValueChange={setLanguage}
                    >
                      <SelectTrigger id={languageLabelId} className="w-full">
                        <SelectValue>{getLanguageName(language)}</SelectValue>
                      </SelectTrigger>
                      <SelectContent className="max-h-72">
                        {languages.map((locale) => (
                          <SelectItem key={locale} value={locale}>
                            {getLanguageName(locale)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}
              </div>
            )}

            {step.name === 'error' && (
              <p
                className="text-destructive flex items-center gap-2 text-sm"
                role="alert"
                data-testid="guide-error"
              >
                <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
                {step.message}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                onClick={() => void make()}
                data-testid="guide-download"
              >
                {t('dialog.download')}
              </Button>
              {(guide.sections.length > 1 || languages.length > 1) && (
                <Button
                  type="button"
                  variant="link"
                  className="ml-auto"
                  aria-expanded={customizing}
                  onClick={() => setCustomizing(!customizing)}
                >
                  {customizing
                    ? t('dialog.hide_options')
                    : t('dialog.customize')}
                </Button>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
