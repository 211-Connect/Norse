import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { appConfigContext } from '../src/app/(app)/shared/context/app-config-context';
import { buildSearchUrl } from '../src/app/(app)/features/search/utils/buildSearchUrl';
import { EmergencyLine } from '../src/app/(app)/features/search/components/emergency-line';
import { DialButton } from '../src/app/(app)/features/search/components/dial-button';
import {
  EmergencyBox,
  HotlineNumbers,
} from '../src/app/(app)/features/search/components/emergency-box';
import { suggestionPickChanges } from '../src/app/(app)/features/search/v2/landing';
import { nextV2Params } from '../src/app/(app)/features/search/v2/v2-contract';

const asV2Tenant = (el: ReturnType<typeof createElement>) =>
  createElement(
    appConfigContext.Provider,
    { value: { featureFlags: { enableV2Api: true } } as never },
    el,
  );

const read = (path: string) => readFileSync(path, 'utf8');
const APP = 'src/app/(app)/';

const HOTLINES = [
  { label: 'Suicide and Crisis Lifeline', number: '988' },
  { label: 'Emergency', number: '911' },
];

test('dialing: every emergency control on a v2 tenant renders a tel: link', () => {
  const html = [
    renderToStaticMarkup(
      asV2Tenant(createElement(EmergencyLine, { hotlines: HOTLINES })),
    ),
    renderToStaticMarkup(
      asV2Tenant(createElement(HotlineNumbers, { hotlines: HOTLINES })),
    ),
    renderToStaticMarkup(
      asV2Tenant(
        createElement(HotlineNumbers, { hotlines: HOTLINES, soft: true }),
      ),
    ),
    renderToStaticMarkup(
      asV2Tenant(createElement(EmergencyBox, { hotlines: HOTLINES })),
    ),
    renderToStaticMarkup(
      asV2Tenant(
        createElement(DialButton, { number: '211', children: 'Call 211' }),
      ),
    ),
  ].join('\n');
  assert.match(html, /href="tel:911"/);
  assert.match(html, /href="tel:988"/);
  assert.match(html, /href="tel:211"/);
  assert.doesNotMatch(html, /data-no-dial|Test mode/);
  assert.match(html, /988/);
  assert.match(html, /911/);
});

test('suggestions: the need box reuses the v1 options and list, with no list of its own', () => {
  const box = read(`${APP}shared/components/search/need-box.tsx`);
  const bar = read(`${APP}shared/components/search/search-bar.tsx`);
  assert.match(box, /useSearchBarOptions/);
  assert.match(box, /AutocompleteListbox/);
  assert.match(box, /groupAutocompleteOptions/);
  assert.doesNotMatch(box, /<ul|<li|useSearchSuggestions/);
  assert.match(bar, /export function useSearchBarOptions/);
  assert.match(bar, /enableOrganizationSearch/);
  assert.match(bar, /const \{ options, isLoading \} = useSearchBarOptions/);
});

test('suggestion pick: any row opens the results with no questions; an organization row scopes it', () => {
  assert.deepEqual(suggestionPickChanges({ value: 'Food Banks' }), {
    query: 'Food Banks',
    query_type: null,
    query_label: null,
    asked: null,
    refine: null,
    needs: null,
    not_needed: null,
    unanswered: null,
    passed_needs: null,
    crisis: null,
    urgency: null,
    organization_id: null,
  });
  assert.equal(
    suggestionPickChanges({ value: 'Mercy House', organizationId: 'org-1' })
      .organization_id,
    'org-1',
  );
  const nextParams = nextV2Params(
    new URLSearchParams('query=food&refine=1&asked=q1&organization_id=old'),
    suggestionPickChanges({ value: 'Rent Help' }),
  );
  assert.equal(nextParams.get('query'), 'Rent Help');
  assert.equal(nextParams.get('refine'), null);
  assert.equal(nextParams.get('asked'), null);
  assert.equal(nextParams.get('organization_id'), null);
});

test('progress label: removed from the guide and the landing helpers', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.doesNotMatch(guide, /guide-progress|progressLabel/);
  assert.doesNotMatch(
    read(`${APP}features/search/v2/landing.ts`),
    /progressLabel/,
  );
});

test('find actions: no Skip button, None of these left, Show results right', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.doesNotMatch(guide, /guide-skip-question|Skip question/);
  const row = guide.slice(guide.indexOf('showBottomBar({'));
  assert.ok(
    row.indexOf('guide-none-of-these') < row.indexOf('guide-see-results'),
  );
  assert.match(
    row,
    /className="ml-auto [^"]*"\s+data-testid="guide-see-results"/,
  );
});

test('question box: larger text and a stronger background', () => {
  const card = read(`${APP}features/search/components/search-follow-up.tsx`);
  assert.match(card, /card: 'border-primary\/40 bg-primary\/15'/);
  assert.match(card, /<span className="min-w-0 text-lg font-semibold">/);
});

test('map legend: starts closed behind its button at every width', () => {
  const legend = read(`${APP}features/search/components/map-legend.tsx`);
  assert.doesNotMatch(legend, /lg:hidden|lg:flex/);
  assert.match(legend, /isOpen \? 'flex' : 'hidden'/);
});

test('compact bar: one button with an accessible name, whole bar clickable', () => {
  const landing = read(`${APP}features/search/components/search-landing.tsx`);
  const bar = landing.slice(
    landing.indexOf('{compact && ('),
    landing.indexOf('<form'),
  );
  assert.match(
    bar,
    /<button[\s\S]*aria-label=\{`Edit your search: \$\{query\}`\}/,
  );
  assert.match(
    bar,
    /onClick=\{editSearch\}[\s\S]*data-testid="landing-compact"/,
  );
  assert.match(
    landing,
    /const editSearch = \(\) => \{\s*primeKeyboard\(\);\s*setEditing\(true\);/,
  );
  assert.match(bar, /w-full/);
});

test('new search from the results page: no predicted taxonomy, no old answers', () => {
  const url = buildSearchUrl({
    query: 'need food for my kids tonight',
    searchEngine: 'v2' as never,
    skipLegacyLinkCheck: true,
  });
  assert.doesNotMatch(url, /taxonomy=/);
  for (const key of [
    'asked',
    'needs',
    'passed_needs',
    'urgency',
    'other',
    'refine',
  ]) {
    assert.doesNotMatch(url, new RegExp(`[?&]${key}=`));
  }
  const box = read(`${APP}shared/components/search/search-inline-box.tsx`);
  assert.doesNotMatch(box, /predictSearchNeeds|taxonomies:/);
});

test('a changed query text drops the old answers from the v2 call', () => {
  const current = new URLSearchParams(
    'query=rent&needs=N-HOU-02&passed_needs=N-HOU-01&urgency=U-3&asked=emergency',
  );
  const next = nextV2Params(current, {
    query: 'need food for my kids tonight',
  });
  for (const key of ['needs', 'passed_needs', 'urgency']) {
    assert.equal(next.get(key), null, key);
  }
});

test('landing wait: one status line, no skeleton and no buttons before the first answer', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.match(guide, /const waiting = \(!data && !error\) \|\| finished;/);
  assert.doesNotMatch(guide, /\{!data && !error && <GuideSkeleton \/>\}/);
  assert.match(guide, /showBottomBar\(\{\s*waiting,\s*showBar,/);
  assert.match(guide, /\{data && \(showLocation \|\| card\) && \(/);
});

test('guide actions: the row sticks to the bottom of the dialog and stays one row on a phone', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  const row = guide.slice(guide.indexOf('showBottomBar({'));
  assert.match(row.slice(0, 1200), /sticky -bottom-5/);
  assert.match(row.slice(0, 1200), /max-sm:flex-nowrap/);
  assert.match(row, /Skip question/);
  assert.match(guide, /'Skip to results'/);
  assert.match(row, /skipToResults/);
  assert.doesNotMatch(row, /Skip this question|Skip to results \(/);
});

test('landing close: focus goes to the home search box, after the path is home', () => {
  const landing = read(`${APP}features/search/components/search-landing.tsx`);
  assert.match(
    landing,
    /focusWhenReady\('\/', '\[data-testid="search-trigger"\]'\)/,
  );
  assert.match(landing, /new URL\(document\.URL\)\.pathname === path/);
});

test('refine card: quiet questions start collapsed on a phone only', () => {
  const src = read(`${APP}features/search/components/search-follow-up.tsx`);
  assert.match(src, /const quiet = !v2 \|\| styleOf\(v2\) === 'subtle';/);
  assert.match(
    src,
    /if \(quiet && !blocking && window\.matchMedia\(PHONE_QUERY\)\.matches\) \{\s*setCollapsed\(true\);/,
  );
});

test('the emergency popup is gone: the guide and refine card use the crisis view', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  const card = read(`${APP}features/search/components/search-follow-up.tsx`);
  assert.doesNotMatch(
    guide + card,
    /EmergencyPopup|emergencyPopupDismissedAtom|emergencyPopupMode|isDangerDismissed|emergencyPopupOpenAtom/,
  );
  assert.match(guide, /useCrisis\(\)/);
  assert.match(card, /useCrisis\(\)/);
  assert.doesNotMatch(card, /crisis-side/);
  assert.match(card, /crisis-yes-now/);
  assert.match(card, /crisis-okay/);
});

test('guide: no back arrow, no pick-all hint, no option counts (B7)', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.doesNotMatch(guide, /guide-back"|previous_question|Pick all that fit/);
  assert.doesNotMatch(guide, /OptionCount/);
});

test('isUrgencyAnswered: only U-1 to U-4 count as answered', async () => {
  const { isUrgencyAnswered } =
    await import('../src/app/(app)/features/search/v2/v2-contract');
  assert.equal(isUrgencyAnswered('U-1'), true);
  assert.equal(isUrgencyAnswered('U-2'), true);
  assert.equal(isUrgencyAnswered('U-0'), false);
  assert.equal(isUrgencyAnswered('U-X'), false);
  assert.equal(isUrgencyAnswered(null), false);
});

test('bottom bar: Continue replaces Show results now while options are picked; no Continue below the list', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.equal(guide.match(/data-testid="guide-continue"/g)?.length, 1);
  const bar = guide.slice(guide.indexOf('showBottomBar({'));
  assert.ok(bar.includes('data-testid="guide-continue"'));
  assert.match(bar, /picks\.length === 0 && \(/);
  assert.ok(
    guide.indexOf('data-testid="guide-continue"') >
      guide.indexOf('showBottomBar({'),
  );
});

test('crisis line: the first search shows the two small buttons, no large 988 button', () => {
  const form = read(`${APP}shared/components/search/search-need-form.tsx`);
  assert.match(form, /<EmergencyLine \/>/);
  assert.doesNotMatch(form, /SearchCrisisButton|in a crisis/);
  const html = renderToStaticMarkup(
    asV2Tenant(createElement(EmergencyLine, { hotlines: HOTLINES })),
  );
  assert.match(html, /always-on-911-link/);
  assert.match(html, /always-on-988-link/);
});

test('landing and need form draw the line with no props', () => {
  for (const f of [
    'features/search/components/search-landing.tsx',
    'shared/components/search/search-need-form.tsx',
  ]) {
    const src = read(`${APP}${f}`);
    assert.match(src, /<EmergencyLine \/>/);
    assert.doesNotMatch(src, /DEFAULT_HOTLINES/);
  }
  const html = renderToStaticMarkup(
    asV2Tenant(createElement(EmergencyLine, {})),
  );
  assert.match(html, /always-on-911-link/);
  assert.match(html, /always-on-988-link/);
});

test('hotlines only from the response: none sent draws nothing (HotlineNumbers, EmergencyBox)', () => {
  for (const el of [
    createElement(HotlineNumbers, {}),
    createElement(HotlineNumbers, { hotlines: [] }),
  ]) {
    const html = renderToStaticMarkup(asV2Tenant(el));
    assert.equal(html, '');
  }
  const box = renderToStaticMarkup(asV2Tenant(createElement(EmergencyBox, {})));
  assert.doesNotMatch(box, /tel:|911|988/);
  const one = renderToStaticMarkup(
    asV2Tenant(
      createElement(HotlineNumbers, {
        hotlines: [{ label: 'Care line', number: '555' }],
      }),
    ),
  );
  assert.match(one, /tel:555/);
  assert.doesNotMatch(one, /911|988/);
});

test('phone: the landing header block (chips and search box) stays put without a sticky hack', () => {
  const landing = read(`${APP}features/search/components/search-landing.tsx`);
  const header =
    landing.match(/className="([^"]*)"\s*data-testid="landing-header"/)?.[1] ??
    '';
  assert.match(header, /shrink-0/);
  assert.doesNotMatch(landing, /max-sm:sticky/);
});

test('phone: the card keeps its top padding and the landing header does not fight it', () => {
  const landing = read(`${APP}features/search/components/search-landing.tsx`);
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  assert.match(guide, /max-sm:rounded-none max-sm:pt-\[4\.25rem\]/);
  const header =
    landing.match(/className="([^"]*)"\s*data-testid="landing-header"/)?.[1] ??
    '';
  assert.doesNotMatch(header, /max-sm:-top-|max-sm:-mt-|max-sm:pt-/);
});

test('desktop guard: every full-screen / no-header rule in the layer is max-sm only', () => {
  const guide = read(`${APP}shared/components/search/search-guide.tsx`);
  const cls =
    guide.match(/'fixed top-\[calc\(var\(--guide-top\)[^']*'/)?.[0] ?? '';
  assert.ok(cls, 'dialog class found');
  for (const token of [
    'top-0',
    'left-0',
    'h-dvh',
    'w-full',
    'rounded-none',
    'translate-x-0',
    'pt-[4.25rem]',
  ]) {
    assert.ok(
      cls
        .split(/\s+/)
        .filter((t) => t.includes(token))
        .every((t) => t.startsWith('max-sm:')),
      `${token} must be max-sm only`,
    );
  }
  assert.match(guide, /bg-black\/40 max-sm:hidden/);
  assert.match(guide, /document\.querySelector\('header'\)/);
  const bar = guide.slice(
    guide.indexOf('data-testid="guide-top-bar"'),
    guide.indexOf('data-testid="guide-top-bar"') + 200,
  );
  assert.match(bar, /sm:hidden/);
});

test('soft emergency question renders the question and three answers', async () => {
  const { refineQuestionOf } =
    await import('../src/app/(app)/features/search/v2/v2-contract');
  const q = refineQuestionOf(
    {
      clarification: {
        rules_version: 'r',
        questions: [
          {
            id: 'emergency',
            type: 'emergency',
            placement: 'before_results',
            stem: 'Are you in danger right now?',
            options: [],
            multi_select: false,
            allow_other: false,
            none_of_these: false,
            hotlines: HOTLINES,
          },
        ],
      },
    } as never,
    null,
    null,
  )!;
  const html = renderToStaticMarkup(
    asV2Tenant(
      createElement(EmergencyBox, {
        soft: true,
        hotlines: HOTLINES,
        question: {
          id: q.id,
          text: q.stem,
          answers: q.options.map((o) => ({ label: o.label, add: [o.value] })),
        } as never,
        onSkip: () => undefined,
      }),
    ),
  );
  assert.match(html, /Are you in danger right now\?/);
  assert.match(html, /Yes, I am in danger/);
  assert.match(html, /No, I am safe, I need help today/);
  assert.match(html, /No, I am safe, I need help this week/);
  assert.match(html, /data-testid="emergency-skip"/);
  assert.match(html, /Skip to results/);
});

test('skip text: v2_skip_to_results is in the en and es common.json', () => {
  for (const [lang, text] of [
    ['en', 'Skip to results'],
    ['es', 'Ir a los resultados'],
  ]) {
    const json = JSON.parse(read(`public/locales/${lang}/common.json`));
    assert.equal(json.v2_skip_to_results, text, lang);
  }
});

test('the skip text is a t() key, with no strings left', () => {
  const box = read(`${APP}features/search/components/emergency-box.tsx`);
  assert.match(box, /t\('v2_skip_to_results', 'Skip to results'\)/);
  assert.doesNotMatch(box, /skipLabel|stringsOf|strings\./);
});

test('EmergencyBox busy: the answers and Skip are disabled, the numbers are not', () => {
  const html = renderToStaticMarkup(
    asV2Tenant(
      createElement(EmergencyBox, {
        busy: true,
        soft: true,
        hotlines: HOTLINES,
        question: {
          id: 'emergency',
          text: 'In danger?',
          answers: [{ label: 'Safe', add: [], value: 'U-1' }],
        } as never,
        onSkip: () => undefined,
      }),
    ),
  );
  assert.equal(html.match(/<button[^>]*disabled=""/g)?.length, 2);
  assert.match(html, /href="tel:911"/);
});

test('possible-crisis question: copy in the card fallbacks, en and es', () => {
  const card = read(`${APP}features/search/components/search-follow-up.tsx`);
  const COPY = {
    v2_crisis_prompt: [
      'Are you or someone else in danger right now?',
      '¿Usted u otra persona está en peligro en este momento?',
    ],
    v2_crisis_yes_now: [
      'Yes, someone is in danger',
      'Sí, alguien está en peligro',
    ],
    v2_crisis_okay: [
      'No, show me normal results',
      'No, mostrar los resultados normales',
    ],
  };
  for (const [i, locale] of ['en', 'es'].entries()) {
    const strings = JSON.parse(read(`public/locales/${locale}/common.json`));
    for (const [key, text] of Object.entries(COPY)) {
      assert.equal(strings[key], text[i]);
    }
  }
  for (const [key, [en]] of Object.entries(COPY)) {
    assert.ok(
      card.replace(/\s+/g, ' ').includes(`t( '${key}', '${en}', )`) ||
        card.replace(/\s+/g, ' ').includes(`t('${key}', '${en}')`),
      key,
    );
  }
});

test('taxonomy suggestion pick writes the v1 taxonomy URL, and a typed query drops it', () => {
  const picked = nextV2Params(
    new URLSearchParams('query=food&query_type=hybrid&refine=1'),
    suggestionPickChanges({
      value: 'Food Pantries',
      query: 'BD-1800.2000',
      queryType: 'taxonomy',
    }),
  );
  assert.equal(picked.get('query'), 'BD-1800.2000');
  assert.equal(picked.get('query_type'), 'taxonomy');
  assert.equal(picked.get('query_label'), 'Food Pantries');
  const typed = nextV2Params(picked, { query: 'rent help' });
  assert.equal(typed.get('query_type'), null);
  assert.equal(typed.get('query_label'), null);
});
