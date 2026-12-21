import { get } from 'radash';

import { ResourceDirectoryBadgeListItem } from '../collections/ResourceDirectories/types/badge';
import { ResourceDirectorySuggestionListItem } from '../collections/ResourceDirectories/types/suggestion';
import { ResourceDirectoryTopicListItem } from '../collections/ResourceDirectories/types/topic';
import { ResourceDirectory } from '../payload-types';

interface ChangeDetail {
  path: string;
  before: any;
  after: any;
}

type ResourceLayoutColumnGroup = NonNullable<
  NonNullable<ResourceDirectory['resource']>['leftColumn']
>[number];
type ResourceLayoutItem = NonNullable<
  ResourceLayoutColumnGroup['items']
>[number];
type SearchCardLayoutItem = NonNullable<
  ResourceDirectory['search']['cardLayout']
>[number];

type CustomMenuItem = NonNullable<
  NonNullable<ResourceDirectory['header']>['customMenu']
>[number];

/** Menus whose item names are auto-translated (see customMenuField.ts). */
export const CUSTOM_MENU_PATHS = [
  'header.customMenu',
  'footer.customMenu',
] as const;

/**
 * The only `localized: true` fields on a Custom Attribute layout item
 * (see customAttributeFields.ts). icon/iconColor/size/titleBelow/url/urlTarget
 * are configuration, not user-facing copy, and must not be diffed here.
 */
const CUSTOM_ATTRIBUTE_TEXT_FIELDS = [
  'title',
  'subtitle',
  'description',
] as const;

export const AUTO_TRANSLATED_STRING_PATHS = [
  'resource.categoriesText',
  'resource.lastAssuredText',
  'brand.printableDocuments.ctaText',
  'topics.backText',
  'topics.customHeading',
  'search.texts.title',
  'search.texts.queryInputPlaceholder',
  'search.texts.locationInputPlaceholder',
  'search.texts.suggestionHeaders.suggestions',
  'search.texts.suggestionHeaders.taxonomies',
  'search.texts.viewDetailsText',
  'search.texts.noResultsTitle',
  'search.texts.noResultsFallbackText',
  'header.favoritesButtonLabel',
  'header.feedbackButtonLabel',
  'landingPages.templates.title',
  'landingPages.templates.description',
  'landingPages.templates.h1',
  'landingPages.templates.intro',
  'guides.texts.heading',
  'guides.texts.intro',
  'guides.texts.organizationLink',
];

function deepLocalizedDiff(
  before: ResourceDirectory,
  after: ResourceDirectory,
): ChangeDetail[] {
  const changes: ChangeDetail[] = [];

  if (!before || !after) {
    return changes;
  }

  AUTO_TRANSLATED_STRING_PATHS.forEach((path) => {
    if (get(before, path) !== get(after, path)) {
      changes.push({
        path,
        before: get(before, path),
        after: get(after, path),
      });
    }
  });

  // TOPICS

  const beforeTopics: ResourceDirectoryTopicListItem[] = get(
    before,
    'topics.list',
    [],
  );
  const afterTopics: ResourceDirectoryTopicListItem[] = get(
    after,
    'topics.list',
    [],
  );

  const beforeTopicsMap = new Map(
    beforeTopics.map((topic) => [topic.id, topic]),
  );
  const afterTopicsMap = new Map(afterTopics.map((topic) => [topic.id, topic]));

  afterTopics.forEach((afterTopic, index) => {
    const beforeTopic = beforeTopicsMap.get(afterTopic.id);

    if (!beforeTopic) {
      changes.push({
        path: `topics.list.${index}.name`,
        before: undefined,
        after: afterTopic.name,
      });
    } else if (beforeTopic.name !== afterTopic.name) {
      changes.push({
        path: `topics.list.${index}.name`,
        before: beforeTopic.name,
        after: afterTopic.name,
      });
    }

    const beforeSubtopics = beforeTopic?.subtopics || [];
    const afterSubtopics = afterTopic?.subtopics || [];

    const beforeSubtopicsMap = new Map(
      beforeSubtopics.map((st) => [st.id, st]),
    );
    const afterSubtopicsMap = new Map(afterSubtopics.map((st) => [st.id, st]));

    afterSubtopics.forEach((afterSubtopic, subIndex: number) => {
      const beforeSubtopic = beforeSubtopicsMap.get(afterSubtopic.id);

      if (!beforeSubtopic) {
        changes.push({
          path: `topics.list.${index}.subtopics.${subIndex}.name`,
          before: undefined,
          after: afterSubtopic.name,
        });
      } else if (beforeSubtopic.name !== afterSubtopic.name) {
        changes.push({
          path: `topics.list.${index}.subtopics.${subIndex}.name`,
          before: beforeSubtopic.name,
          after: afterSubtopic.name,
        });
      }
    });

    beforeSubtopics.forEach((beforeSubtopic, subIndex: number) => {
      if (!afterSubtopicsMap.has(beforeSubtopic.id)) {
        changes.push({
          path: `topics.list.${index}.subtopics.${subIndex}.name`,
          before: beforeSubtopic.name,
          after: undefined,
        });
      }
    });
  });

  beforeTopics.forEach((beforeTopic, index) => {
    if (!afterTopicsMap.has(beforeTopic.id)) {
      changes.push({
        path: `topics.list.${index}.name`,
        before: beforeTopic.name,
        after: undefined,
      });
    }
  });

  // SUGGESTIONS

  const beforeSuggestions: ResourceDirectorySuggestionListItem[] = get(
    before,
    'suggestions',
    [],
  );
  const afterSuggestions: ResourceDirectorySuggestionListItem[] = get(
    after,
    'suggestions',
    [],
  );

  const beforeSuggestionsMap = new Map(beforeSuggestions.map((s) => [s.id, s]));
  const afterSuggestionsMap = new Map(afterSuggestions.map((s) => [s.id, s]));

  afterSuggestions.forEach((afterSuggestion, index) => {
    const beforeSuggestion = beforeSuggestionsMap.get(afterSuggestion.id);

    if (!beforeSuggestion) {
      changes.push({
        path: `suggestions.${index}.value`,
        before: undefined,
        after: afterSuggestion.value,
      });
    } else if (beforeSuggestion.value !== afterSuggestion.value) {
      changes.push({
        path: `suggestions.${index}.value`,
        before: beforeSuggestion.value,
        after: afterSuggestion.value,
      });
    }
  });

  beforeSuggestions.forEach((beforeSuggestion, index) => {
    if (!afterSuggestionsMap.has(beforeSuggestion.id)) {
      changes.push({
        path: `suggestions.${index}.value`,
        before: beforeSuggestion.value,
        after: undefined,
      });
    }
  });

  // BADGES

  const beforeBadges: ResourceDirectoryBadgeListItem[] = get(
    before,
    'badges.list',
    [],
  );
  const afterBadges: ResourceDirectoryBadgeListItem[] = get(
    after,
    'badges.list',
    [],
  );

  const beforeBadgesMap = new Map(beforeBadges.map((b) => [b.id, b]));
  const afterBadgesMap = new Map(afterBadges.map((b) => [b.id, b]));

  afterBadges.forEach((afterBadge, index) => {
    const beforeBadge = beforeBadgesMap.get(afterBadge.id);

    (['badgeLabel', 'tooltip'] as const).forEach((field) => {
      if (!beforeBadge) {
        if (afterBadge[field]) {
          changes.push({
            path: `badges.list.${index}.${field}`,
            before: undefined,
            after: afterBadge[field],
          });
        }
      } else if (beforeBadge[field] !== afterBadge[field]) {
        changes.push({
          path: `badges.list.${index}.${field}`,
          before: beforeBadge[field],
          after: afterBadge[field],
        });
      }
    });
  });

  beforeBadges.forEach((beforeBadge, index) => {
    if (!afterBadgesMap.has(beforeBadge.id)) {
      (['badgeLabel', 'tooltip'] as const).forEach((field) => {
        if (beforeBadge[field]) {
          changes.push({
            path: `badges.list.${index}.${field}`,
            before: beforeBadge[field],
            after: undefined,
          });
        }
      });
    }
  });

  // ALERTS (from common tab)

  const beforeAlerts: NonNullable<
    NonNullable<ResourceDirectory['common']>['alert']
  > = get(before, 'common.alert', []);
  const afterAlerts: NonNullable<
    NonNullable<ResourceDirectory['common']>['alert']
  > = get(after, 'common.alert', []);

  const beforeAlertsMap = new Map(beforeAlerts.map((a) => [a.id, a]));
  const afterAlertsMap = new Map(afterAlerts.map((a) => [a.id, a]));

  afterAlerts.forEach((afterAlert, index) => {
    const beforeAlert = beforeAlertsMap.get(afterAlert.id);

    (['text', 'buttonText'] as const).forEach((field) => {
      if (!beforeAlert) {
        if (afterAlert[field]) {
          changes.push({
            path: `common.alert.${index}.${field}`,
            before: undefined,
            after: afterAlert[field],
          });
        }
      } else if (beforeAlert[field] !== afterAlert[field]) {
        changes.push({
          path: `common.alert.${index}.${field}`,
          before: beforeAlert[field],
          after: afterAlert[field],
        });
      }
    });
  });

  beforeAlerts.forEach((beforeAlert, index) => {
    if (!afterAlertsMap.has(beforeAlert.id)) {
      (['text', 'buttonText'] as const).forEach((field) => {
        if (beforeAlert[field]) {
          changes.push({
            path: `common.alert.${index}.${field}`,
            before: beforeAlert[field],
            after: undefined,
          });
        }
      });
    }
  });

  // SEARCH FACETS

  const beforeFacets: NonNullable<ResourceDirectory['search']['facets']> = get(
    before,
    'search.facets',
    [],
  );
  const afterFacets: NonNullable<ResourceDirectory['search']['facets']> = get(
    after,
    'search.facets',
    [],
  );

  const beforeFacetsMap = new Map(beforeFacets.map((f) => [f.id, f]));
  const afterFacetsMap = new Map(afterFacets.map((f) => [f.id, f]));

  afterFacets.forEach((afterFacet, index) => {
    const beforeFacet = beforeFacetsMap.get(afterFacet.id);

    if (!beforeFacet) {
      changes.push({
        path: `search.facets.${index}.name`,
        before: undefined,
        after: afterFacet.name,
      });
    } else if (beforeFacet.name !== afterFacet.name) {
      changes.push({
        path: `search.facets.${index}.name`,
        before: beforeFacet.name,
        after: afterFacet.name,
      });
    }
  });

  beforeFacets.forEach((beforeFacet, index) => {
    if (!afterFacetsMap.has(beforeFacet.id)) {
      changes.push({
        path: `search.facets.${index}.name`,
        before: beforeFacet.name,
        after: undefined,
      });
    }
  });

  // RESOURCE CUSTOM ATTRIBUTES (leftColumn / rightColumn layout items)

  (['leftColumn', 'rightColumn'] as const).forEach((columnKey) => {
    const beforeGroups: ResourceLayoutColumnGroup[] = get(
      before,
      `resource.${columnKey}`,
      [],
    );
    const afterGroups: ResourceLayoutColumnGroup[] = get(
      after,
      `resource.${columnKey}`,
      [],
    );

    const beforeGroupsMap = new Map(
      beforeGroups.map((group) => [group.id, group]),
    );

    afterGroups.forEach((afterGroup, groupIndex) => {
      const beforeGroup = beforeGroupsMap.get(afterGroup.id);

      const beforeItems: ResourceLayoutItem[] = beforeGroup?.items || [];
      const afterItems: ResourceLayoutItem[] = afterGroup.items || [];

      const beforeItemsMap = new Map(
        beforeItems.map((item) => [item.id, item]),
      );

      afterItems.forEach((afterItem, itemIndex) => {
        const beforeItem = beforeItemsMap.get(afterItem.id);

        CUSTOM_ATTRIBUTE_TEXT_FIELDS.forEach((field) => {
          const beforeValue = beforeItem?.customAttribute?.[field];
          const afterValue = afterItem.customAttribute?.[field];

          if (beforeValue !== afterValue) {
            changes.push({
              path: `resource.${columnKey}.${groupIndex}.items.${itemIndex}.customAttribute.${field}`,
              before: beforeValue,
              after: afterValue,
            });
          }
        });
      });
    });
  });

  // HEADER / FOOTER MENU ITEM NAMES (the links are shared by every locale)

  CUSTOM_MENU_PATHS.forEach((menuPath) => {
    const beforeMenu: CustomMenuItem[] = get(before, menuPath, []);
    const afterMenu: CustomMenuItem[] = get(after, menuPath, []);
    const beforeMenuMap = new Map(beforeMenu.map((item) => [item.id, item]));

    afterMenu.forEach((afterItem, index) => {
      const beforeName = beforeMenuMap.get(afterItem.id)?.name;
      if (beforeName !== afterItem.name) {
        changes.push({
          path: `${menuPath}.${index}.name`,
          before: beforeName,
          after: afterItem.name,
        });
      }
    });
  });

  // SEARCH CARD LAYOUT CUSTOM ATTRIBUTES

  const beforeCardLayout: SearchCardLayoutItem[] = get(
    before,
    'search.cardLayout',
    [],
  );
  const afterCardLayout: SearchCardLayoutItem[] = get(
    after,
    'search.cardLayout',
    [],
  );

  const beforeCardLayoutMap = new Map(
    beforeCardLayout.map((item) => [item.id, item]),
  );

  afterCardLayout.forEach((afterItem, itemIndex) => {
    const beforeItem = beforeCardLayoutMap.get(afterItem.id);

    CUSTOM_ATTRIBUTE_TEXT_FIELDS.forEach((field) => {
      const beforeValue = beforeItem?.customAttribute?.[field];
      const afterValue = afterItem.customAttribute?.[field];

      if (beforeValue !== afterValue) {
        changes.push({
          path: `search.cardLayout.${itemIndex}.customAttribute.${field}`,
          before: beforeValue,
          after: afterValue,
        });
      }
    });
  });

  return changes;
}

export function getChangedLocalizedPaths(
  before: ResourceDirectory,
  after: ResourceDirectory,
): string[] {
  const changes = deepLocalizedDiff(before, after);
  return changes.map((change) => change.path);
}
