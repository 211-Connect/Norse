import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
} from '@react-pdf/renderer';

import {
  type PrintableDirectoryPdfData,
  type PrintableDirectoryPdfHeaderFooterData,
} from '@/app/(app)/shared/utils/printable-directory-transformers';

import { usePdfFontFamily } from './pdf-fonts';
import {
  BASE_FONT,
  COLORS,
  getFontScale,
  itemStyles,
  renderVariantItem,
  pairItems,
  splitItemsIntoColumns,
  useDatumLabels,
  type FontSizeMode,
  type PdfStyle,
  type PrintVariant,
} from './pdf-print-primitives';

const styles = StyleSheet.create({
  page: {
    flexDirection: 'column',
    paddingTop: 85,
    paddingBottom: 100,
    paddingHorizontal: 40,
  },
  coverPage: {
    flexDirection: 'column',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 60,
  },
  coverImagePage: {
    flexDirection: 'column',
  },
  coverImage: {
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  },
  coverTitle: {
    fontSize: BASE_FONT.title * 2,
    color: COLORS.primary,
    textAlign: 'center',
    marginBottom: 16,
  },
  coverDescription: {
    fontSize: BASE_FONT.heading,
    color: COLORS.secondary,
    textAlign: 'center',
  },
  coverLogo: {
    position: 'absolute',
    top: 60,
    height: 56,
    objectFit: 'contain',
  },
  coverIntro: {
    fontSize: BASE_FONT.subtitle,
    color: COLORS.secondary,
    textAlign: 'center',
    marginTop: 12,
    maxWidth: 380,
    lineHeight: 1.4,
  },
  coverContents: {
    marginTop: 40,
    width: 360,
    borderTopWidth: 1,
    borderTopColor: COLORS.tertiary,
    paddingTop: 12,
  },
  coverContentsLabel: {
    fontSize: BASE_FONT.subtitle,
    color: COLORS.primary,
    marginBottom: 6,
  },
  coverContentsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    fontSize: BASE_FONT.body,
    paddingVertical: 3,
  },
  coverContentsDetail: {
    color: COLORS.secondary,
  },
  coverNote: {
    position: 'absolute',
    bottom: 60,
    left: 60,
    right: 60,
    fontSize: BASE_FONT.small,
    color: COLORS.secondary,
    textAlign: 'center',
  },
  headerFooterTextEnd: {
    textAlign: 'right',
  },
  headerFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  headerFooterRegionLeft: {
    // Equal widths whatever the content, so the center region sits at
    // the page center.
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 12,
  },
  headerFooterRegionCenter: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerFooterRegionRight: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 12,
  },
  headerFooterTextCentered: {
    fontSize: BASE_FONT.small,
    color: COLORS.secondary,
    textAlign: 'center',
  },
  fullWidth: {
    flex: 1,
  },
  header: {
    position: 'absolute',
    top: 30,
    left: 40,
    right: 40,
  },
  headerSeparator: {
    borderTopWidth: 1,
    borderTopColor: COLORS.secondary,
    height: 3,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.tertiary,
    marginTop: 8,
  },
  footer: {
    position: 'absolute',
    bottom: 40,
    left: 40,
    right: 40,
  },
  headerFooterText: {
    fontSize: BASE_FONT.small,
    color: COLORS.secondary,
  },
  headerFooterLogo: {
    width: 100,
    height: 40,
    objectFit: 'contain',
  },
  content: {
    flex: 1,
    paddingBottom: 8,
  },
  sectionHeading: {
    fontSize: BASE_FONT.title,
    color: COLORS.primary,
    marginTop: 16,
    marginBottom: 4,
  },
  sectionDescription: {
    fontSize: BASE_FONT.body,
    color: COLORS.secondary,
    marginBottom: 10,
  },
  pageNumber: {
    position: 'absolute',
    fontSize: BASE_FONT.body,
    bottom: 22,
    left: 0,
    right: 0,
    textAlign: 'center',
    color: COLORS.secondary,
  },
});

type HeaderFooterRowProps = {
  config: PrintableDirectoryPdfHeaderFooterData;
  brandLogoUrl?: string;
  currentDomain: string;
  currentDate: string;
  positionStyle: PdfStyle;
  withSeparator?: boolean;
};

function HeaderFooterRow({
  config,
  brandLogoUrl,
  currentDomain,
  currentDate,
  positionStyle,
  withSeparator = false,
}: HeaderFooterRowProps) {
  const logoUrl = config.logoUrl || brandLogoUrl;

  const renderPiece = (piece: (typeof config.layout)[number]) => {
    if (piece === 'text' && config.text) {
      return (
        <Text key={piece} style={styles.headerFooterText}>
          {config.text}
        </Text>
      );
    }

    if (piece === 'logo' && logoUrl) {
      return (
        <Image key={piece} style={styles.headerFooterLogo} src={logoUrl} />
      );
    }

    if (piece === 'endText' && config.endText) {
      return (
        <Text
          key={piece}
          style={[styles.headerFooterText, styles.headerFooterTextEnd]}
        >
          {config.endText}
        </Text>
      );
    }

    if (piece === 'domain') {
      return (
        <Text key={piece} style={styles.headerFooterText}>
          {currentDomain}
        </Text>
      );
    }

    if (piece === 'date') {
      return (
        <Text key={piece} style={styles.headerFooterText}>
          {currentDate}
        </Text>
      );
    }

    return null;
  };

  const textIndex = config.layout.indexOf('text');
  const hasCenteredText = textIndex !== -1 && !!config.text;
  const isTextOnly = hasCenteredText && config.layout.length === 1;

  // Pieces that actually render (no logo or empty text leaves a gap).
  const pieces = config.layout.filter((piece) =>
    piece === 'text'
      ? !!config.text
      : piece === 'endText'
        ? !!config.endText
        : piece === 'logo'
          ? !!logoUrl
          : true,
  );
  // The piece that belongs at the page center: the text when present,
  // otherwise the middle one of three (e.g. website · logo · date).
  const centerIndex = hasCenteredText
    ? pieces.indexOf('text')
    : pieces.length === 3
      ? 1
      : -1;

  return (
    <View style={positionStyle} fixed>
      {isTextOnly ? (
        // Nothing beside it: the text may use the full width.
        <View style={styles.headerFooterRow}>
          <Text style={[styles.headerFooterTextCentered, styles.fullWidth]}>
            {config.text}
          </Text>
        </View>
      ) : centerIndex !== -1 ? (
        // Three equal-width regions, so the center piece is centered on the
        // page regardless of how wide the pieces on either side are.
        <View style={styles.headerFooterRow}>
          <View style={styles.headerFooterRegionLeft}>
            {pieces.slice(0, centerIndex).map(renderPiece)}
          </View>
          <View style={styles.headerFooterRegionCenter}>
            {pieces[centerIndex] === 'text' ? (
              <Text style={styles.headerFooterTextCentered}>{config.text}</Text>
            ) : (
              renderPiece(pieces[centerIndex])
            )}
          </View>
          <View style={styles.headerFooterRegionRight}>
            {pieces.slice(centerIndex + 1).map(renderPiece)}
          </View>
        </View>
      ) : (
        <View style={styles.headerFooterRow}>{pieces.map(renderPiece)}</View>
      )}
      {withSeparator && <View style={styles.headerSeparator} />}
    </View>
  );
}

type PDFPrintableDirectoryProps = {
  data: PrintableDirectoryPdfData;
  variant: PrintVariant;
  fontSizeMode: FontSizeMode;
  currentDomain: string;
  currentDate: string;
  brandLogoUrl?: string;
  isBookletLayout?: boolean;
  /**
   * How two columns fill. `columns` (default): the first half of a section
   * down the left, the rest down the right. `rows`: pairs side by side, so
   * every page keeps the list's order (a ranked list, e.g. nearest first,
   * that runs over several pages).
   */
  columnFlow?: 'columns' | 'rows';
};

export function PDFPrintableDirectory({
  data,
  variant,
  fontSizeMode,
  currentDomain,
  currentDate,
  brandLogoUrl,
  isBookletLayout = false,
  columnFlow = 'columns',
}: PDFPrintableDirectoryProps) {
  const fontScale = getFontScale(fontSizeMode);
  const datumLabels = useDatumLabels();
  const isTwoColumn = fontSizeMode !== 'large' && variant !== 'full-listing';
  const { regular, bold } = usePdfFontFamily();

  // A supplied cover image fully replaces the default title/description
  // layout and is rendered as a full-bleed page. These are computed here so
  // they can be slotted in before and after the content pages below.
  const frontCoverPage = data.cover.coverImageUrlFront ? (
    <Page key="cover-front" size="LETTER" style={styles.coverImagePage}>
      <Image style={styles.coverImage} src={data.cover.coverImageUrlFront} />
    </Page>
  ) : (
    <Page
      key="cover-front"
      size="LETTER"
      style={[styles.coverPage, { fontFamily: regular }]}
    >
      {data.cover.showLogo && brandLogoUrl && (
        <Image style={styles.coverLogo} src={brandLogoUrl} />
      )}
      <Text style={[styles.coverTitle, { fontFamily: bold }]}>
        {data.cover.title}
      </Text>
      {data.cover.description && (
        <Text style={styles.coverDescription}>{data.cover.description}</Text>
      )}
      {data.cover.intro && (
        <Text style={styles.coverIntro}>{data.cover.intro}</Text>
      )}
      {data.cover.contents && data.cover.contents.items.length > 0 && (
        <View style={styles.coverContents}>
          <Text style={[styles.coverContentsLabel, { fontFamily: bold }]}>
            {data.cover.contents.label}
          </Text>
          {data.cover.contents.items.map((item) => (
            <View key={item.heading} style={styles.coverContentsRow}>
              <Text>{item.heading}</Text>
              <Text style={styles.coverContentsDetail}>{item.detail}</Text>
            </View>
          ))}
        </View>
      )}
      {data.cover.note && (
        <Text style={styles.coverNote}>{data.cover.note}</Text>
      )}
    </Page>
  );

  const backCoverPage = data.cover.coverImageUrlBack ? (
    <Page key="cover-back" size="LETTER" style={styles.coverImagePage}>
      <Image style={styles.coverImage} src={data.cover.coverImageUrlBack} />
    </Page>
  ) : null;

  return (
    <Document>
      {frontCoverPage}

      <Page size="LETTER" style={[styles.page, { fontFamily: regular }]}>
        <HeaderFooterRow
          config={data.header}
          brandLogoUrl={brandLogoUrl}
          currentDomain={currentDomain}
          currentDate={currentDate}
          positionStyle={styles.header}
          withSeparator
        />

        <View style={styles.content}>
          {data.sections.map((section) => {
            const [leftItems, rightItems] = splitItemsIntoColumns(
              section.items,
            );
            const renderItem = (
              item: PrintableDirectoryPdfData['sections'][number]['items'][number],
            ) =>
              renderVariantItem(
                item,
                variant,
                fontScale,
                datumLabels,
                fontSizeMode === 'default',
              );

            return (
              <View key={section.id}>
                <Text
                  style={[styles.sectionHeading, { fontFamily: bold }]}
                  minPresenceAhead={80}
                >
                  {section.heading}
                </Text>
                {section.description && (
                  <Text style={styles.sectionDescription}>
                    {section.description}
                  </Text>
                )}

                {isTwoColumn && columnFlow === 'rows' ? (
                  pairItems(section.items).map(([left, right]) => (
                    <View
                      key={left.id}
                      style={itemStyles.resourceGridTwoColumns}
                      wrap={false}
                    >
                      <View
                        style={[
                          itemStyles.resourceColumn,
                          itemStyles.resourceColumnLeft,
                        ]}
                      >
                        {renderItem(left)}
                      </View>
                      <View style={itemStyles.resourceColumnSeparator} />
                      <View
                        style={[
                          itemStyles.resourceColumn,
                          itemStyles.resourceColumnRight,
                        ]}
                      >
                        {right && renderItem(right)}
                      </View>
                    </View>
                  ))
                ) : isTwoColumn ? (
                  <View style={itemStyles.resourceGridTwoColumns}>
                    <View
                      style={[
                        itemStyles.resourceColumn,
                        itemStyles.resourceColumnLeft,
                      ]}
                    >
                      {leftItems.map(renderItem)}
                    </View>
                    {rightItems.length > 0 && (
                      <View style={itemStyles.resourceColumnSeparator} />
                    )}
                    {rightItems.length > 0 && (
                      <View
                        style={[
                          itemStyles.resourceColumn,
                          itemStyles.resourceColumnRight,
                        ]}
                      >
                        {rightItems.map(renderItem)}
                      </View>
                    )}
                  </View>
                ) : (
                  <View style={itemStyles.resourceGridOneColumn}>
                    {section.items.map(renderItem)}
                  </View>
                )}
              </View>
            );
          })}
        </View>

        <HeaderFooterRow
          config={data.footer}
          brandLogoUrl={brandLogoUrl}
          currentDomain={currentDomain}
          currentDate={currentDate}
          positionStyle={styles.footer}
        />

        <Text
          style={styles.pageNumber}
          render={({ pageNumber, totalPages }) => {
            if (!isBookletLayout) {
              return `${pageNumber} / ${totalPages}`;
            }

            // Exclude the front (and, if present, back) cover pages from the
            // numbering shown on content pages.
            const coverPageCount = data.cover.coverImageUrlBack ? 2 : 1;
            return `${pageNumber - 1} / ${totalPages - coverPageCount}`;
          }}
          fixed
        />
      </Page>

      {backCoverPage}
    </Document>
  );
}
