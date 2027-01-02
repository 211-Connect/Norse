import { expect, test } from '@playwright/test';

import { V2_API_SITES } from './fixtures/tenants';
import {
  type DirectBody,
  directApi,
  directApiUrl,
  type Params,
} from './v2-api/direct';
import { type LonLat, milesBetween } from './v2-api/geo';

const site = V2_API_SITES.find((s) => s.key === 'WA')!;
const tenantKey = process.env.E2E_TENANT_KEY?.toUpperCase();
const api = directApi(site);

const SEATTLE_POINT = { lat: '47.6062', lng: '-122.3321' };
const HOTLINES = ['911', '988'];
const HOW_SOON = ['U-0', 'U-1', 'U-2', 'U-3', 'U-4'];

type Hit = DirectBody['results'][number];

const leaders = (hits: Hit[]) => hits.filter((hit) => !hit.folded);
const ids = (hits: Hit[]) => hits.map((hit) => hit.id);
const nameOf = (hit: Hit) => `${hit.service_name} (${hit.organization_name})`;
const textOf = (hit: Hit) => JSON.stringify(hit).toLowerCase();
const topFive = async (query: string) =>
  leaders(
    (
      await api.search({
        query,
        ...SEATTLE_POINT,
        distance: '25',
        limit: '5',
      })
    ).results,
  );
const repeats = (values: unknown[]) => values.length - new Set(values).size;
const oldParameters = (body: DirectBody) =>
  (body.notices ?? [])
    .filter((notice) => notice.code === 'old_parameter')
    .map((notice) => (notice as { parameter?: string }).parameter);
const questions = (body: DirectBody) => body.questions ?? [];
const optionValues = (body: DirectBody, index = 0) =>
  (questions(body)[index]?.options ?? []).map(
    (option) => (option as { value: string }).value,
  );
const hotlineNumbers = (body: DirectBody) =>
  (questions(body)[0]?.hotlines ?? []).map((hotline) => hotline.number);
const namedErrors = (body: DirectBody) =>
  (body.errors ?? []).map(({ parameter, code }) => ({ parameter, code }));
const lettersOf = (name: unknown) =>
  String(name)
    .toLowerCase()
    .replace(/\band\b/g, '')
    .replace(/[^a-z]/g, '');

test.describe('v2 search API, called directly', () => {
  test.skip(!directApiUrl, 'set E2E_V2_API_URL to call Norse-API directly');
  test.skip(
    Boolean(tenantKey) && tenantKey !== site.key,
    'the expected services are Washington services',
  );
  test.describe.configure({ mode: 'default', timeout: 120_000 });

  // A caller who wants each address as its own row asks for locations and gets one row per location, nearest first.
  test('group_by=location lists every location as its own row, nearest first', async () => {
    const params = {
      query: 'food',
      ...SEATTLE_POINT,
      sort: 'distance',
      group_by: 'location',
    };
    const rows = [
      ...(await api.search({ ...params, page: '1' })).results,
      ...(await api.search({ ...params, page: '2' })).results,
    ];
    const from: LonLat = [Number(SEATTLE_POINT.lng), Number(SEATTLE_POINT.lat)];
    const miles = rows.flatMap((hit) =>
      hit.lat != null && hit.lng != null
        ? [milesBetween(from, [hit.lng, hit.lat])]
        : [],
    );

    const grouped = await api.search({ ...params, group_by: 'service' });
    const nearFolded = grouped.results.filter(
      (hit) =>
        hit.folded &&
        hit.lat != null &&
        hit.lng != null &&
        milesBetween(from, [hit.lng, hit.lat]) < miles[miles.length - 1],
    );
    expect(
      nearFolded.length,
      'the same search by service folds some near locations',
    ).toBeGreaterThan(0);
    expect(
      ids(nearFolded).filter((id) => !ids(rows).includes(id)),
      'folded locations that have no row of their own',
    ).toEqual([]);
    expect(
      ids(rows.filter((hit) => hit.folded)),
      'no row is marked as another location of a row above',
    ).toEqual([]);
    expect(rows.length, 'two full pages of locations').toBe(50);
    expect(repeats(ids(rows)), 'a location is listed once').toBe(0);
    expect(
      miles.filter((m, i) => i > 0 && m < miles[i - 1] - 0.05),
      'rows are nearest first',
    ).toEqual([]);
  });

  // A caller who shows ten cards asks for ten and gets ten services, with their other locations on top.
  for (const cutoff of ['on', 'loose']) {
    test(`limit counts services, not locations, in the list with relevance_cutoff=${cutoff}`, async () => {
      const body = await api.search({
        query: 'health clinic',
        ...SEATTLE_POINT,
        limit: '10',
        relevance_cutoff: cutoff,
      });

      expect(leaders(body.results).length, 'services on the page').toBe(10);
      expect(
        body.results.length,
        'other locations come on top of the ten services',
      ).toBeGreaterThan(10);
    });
  }

  // A caller chooses how many other locations come with each service, and the number of services stays the same.
  test('followers_per_service sets the other locations per service and leaves the total alone', async () => {
    const params = { query: 'health clinic', ...SEATTLE_POINT, limit: '10' };
    const none = await api.search({ ...params, followers_per_service: '0' });
    const one = await api.search({ ...params, followers_per_service: '1' });
    const all = await api.search(params);
    const followers = one.results.filter((hit) => hit.folded);

    expect(
      ids(none.results.filter((hit) => hit.folded)),
      'no other location with followers_per_service=0',
    ).toEqual([]);
    expect(none.results.length, 'ten services, one row each').toBe(10);
    expect(
      repeats(all.results.filter((hit) => hit.folded).map((h) => h.group_key)),
      'without the parameter some service has two or more other locations',
    ).toBeGreaterThan(0);
    expect(followers.length, 'some other locations with 1').toBeGreaterThan(0);
    expect(
      repeats(followers.map((hit) => hit.group_key)),
      'at most one other location per service with 1',
    ).toBe(0);
    expect(leaders(one.results).length, 'services with 1').toBe(10);
    expect(
      [none.total_items, one.total_items],
      'the total counts services, so it does not move',
    ).toEqual([all.total_items, all.total_items]);
  });

  // A person who scrolls on must not get a wrong or half page as if it were whole; the caller is told to ask again.
  test('a later page that cannot be read whole answers 503', async () => {
    test.skip(
      !process.env.E2E_API_HOLDS_A_READ_ON_PAGE_2,
      'needs an API whose search read is held on page 2 (read-only gate, late.py) and no saved list for this text',
    );
    const params = { query: 'rent help', limit: '10' };

    const second = await api.call({ ...params, page: '2' });
    const first = await api.search({ ...params, page: '1' });

    expect(second.status, 'page 2 with a read that is too late').toBe(503);
    expect(first.results.length, 'page 1 lists services').toBeGreaterThan(0);
  });

  // A caller sends the point as lat and lng; a caller who still sends coords gets the same list and is told the new names.
  test('lat and lng give the same list as coords, and coords is named as an old parameter', async () => {
    const params = { query: 'food', limit: '10' };
    const named = await api.search({ ...params, ...SEATTLE_POINT });
    const old = await api.search({
      ...params,
      coords: `${SEATTLE_POINT.lng},${SEATTLE_POINT.lat}`,
    });

    expect(
      named.location?.selected.some((place) => place.used),
      'lat and lng are used as the search point',
    ).toBe(true);
    expect(ids(old.results), 'same list from coords').toEqual(
      ids(named.results),
    );
    expect(oldParameters(named), 'no notice for the new names').toEqual([]);
    expect(oldParameters(old), 'coords is named as old').toEqual(['coords']);
  });

  // A caller who has not moved to the new request names keeps the same result and learns which name to change.
  test('passed_needs still works like not_needed and is named as old', async () => {
    const params = { query: 'food' };
    const plain = await api.search(params);
    const old = await api.search({ ...params, passed_needs: 'N-FOD-02' });
    const named = await api.search({ ...params, not_needed: 'N-FOD-02' });

    expect(optionValues(plain), 'the answer offers food stamps').toContain(
      'N-FOD-02',
    );
    expect(
      optionValues(old),
      'a passed need is not offered again',
    ).not.toContain('N-FOD-02');
    expect(optionValues(old), 'same answers as not_needed').toEqual(
      optionValues(named),
    );
    expect(oldParameters(old), 'the old name is named').toEqual([
      'passed_needs',
    ]);
  });

  // A caller who still sends the old "declined" is not asked about danger again, and learns the new value.
  test('crisis=declined still works like crisis=no and is named as old', async () => {
    const params = { query: 'i feel hopeless' };
    const plain = await api.search(params);
    const old = await api.search({ ...params, crisis: 'declined' });
    const named = await api.search({ ...params, crisis: 'no' });

    expect(hotlineNumbers(plain), 'the text asks about danger').toEqual(
      expect.arrayContaining(HOTLINES),
    );
    expect(
      questions(old).filter((q) => q.hotlines?.length),
      'no danger question after the person said no',
    ).toEqual([]);
    expect(ids(old.results), 'same list as crisis=no').toEqual(
      ids(named.results),
    );
    expect(questions(old), 'same questions as crisis=no').toEqual(
      questions(named),
    );
    expect(oldParameters(old), 'the old value is named').toEqual(['crisis']);
  });

  // A caller who still sends a dropped parameter gets an answer, not an error, and learns that it does nothing.
  test('area_match is accepted, ignored and named as old', async () => {
    const plain = await api.search({ query: 'food' });
    const answer = await api.call({ query: 'food', area_match: 'intersects' });

    expect(answer.status, 'an old parameter is not an error').toBe(200);
    expect(ids(answer.body.results), 'same list as without it').toEqual(
      ids(plain.results),
    );
    expect(oldParameters(answer.body), 'the old name is named').toEqual([
      'area_match',
    ]);
  });

  // A developer who mistypes a parameter is told which one, on every search route.
  const misspelled: {
    name: string;
    path: string;
    params: Params;
    body?: object;
  }[] = [
    { name: 'search', path: '/v2/search', params: { limt: '5' } },
    { name: 'pins', path: '/v2/search/pins', params: { limt: '5' } },
    { name: 'body search', path: '/v2/search', params: {}, body: { limt: 5 } },
  ];
  for (const route of misspelled) {
    test(`an unknown name is a 400 that names it, on the ${route.name} route`, async () => {
      const answer = await api.call(
        { query: 'food', ...route.params },
        { path: route.path, body: route.body },
      );

      expect(answer.status, 'status for the unknown name limt').toBe(400);
      expect(namedErrors(answer.body), 'errors[] names limt').toEqual([
        { parameter: 'limt', code: 'unknown_parameter' },
      ]);
    });
  }

  // A developer on the old API also gets the list of errors beside the message.
  test('a 400 of the v1 search carries errors[]', async () => {
    const answer = await api.call(
      { query: 'food', query_type: 'text', limit: '5000' },
      { path: '/search' },
    );

    expect(answer.status, 'status for limit=5000').toBe(400);
    expect(
      answer.body.errors?.map((error) => error.message),
      'errors[] says what is wrong',
    ).toEqual(['limit must not be greater than 300']);
  });

  // A caller builds its own need menu from the list of areas and needs, in the person's language.
  test('GET /v2/needs lists 16 need areas, named in the asked language', async () => {
    const list = async (locale: string) => {
      const answer = await api.call({}, { path: '/v2/needs', locale });
      expect(answer.status, `GET /v2/needs in ${locale}`).toBe(200);
      return (
        answer.body as unknown as {
          needs: { code: string; name: string; needs: unknown[] }[];
        }
      ).needs;
    };
    const english = await list('en');
    const spanish = await list('es');

    expect(english.length, 'need areas').toBe(16);
    expect(
      english.filter((area) => area.needs.length === 0),
      'every area has needs',
    ).toEqual([]);
    expect(
      spanish.map((area) => area.code),
      'same areas in Spanish',
    ).toEqual(english.map((area) => area.code));
    expect(
      spanish.find((area) => area.code === 'N-FOD')?.name,
      'the food area in Spanish',
    ).toBe('Comida y agua');
  });

  // A Spanish speaker reads the need names of an answer in Spanish.
  test('a search answer names its needs in the request language', async () => {
    const body = await api.search({ query: 'comida' }, { locale: 'es' });

    expect(body.need_names?.['N-FOD-01'], 'need_names in Spanish').toBe(
      'Dinero para comida',
    );
  });

  // A person who types an organization name, with dots or with an ampersand, gets that organization's services.
  for (const [written, letters] of [
    ['Y.W.C.A.', 'ywca'],
    ['Boys&Girls', 'boysgirls'],
  ]) {
    test(`organization_name=${written} lists only that organization`, async () => {
      const body = await api.search({
        query: '',
        organization_name: written,
        limit: '50',
      });

      expect(body.results.length, 'services found').toBeGreaterThan(0);
      expect(
        body.results
          .map((hit) => hit.organization_name)
          .filter((name) => !lettersOf(name).includes(letters)),
        'services of other organizations',
      ).toEqual([]);
    });
  }

  // A caller who sends an empty organization by mistake is told, instead of getting every service.
  test('a blank organization_name is a 400 that names it', async () => {
    const answer = await api.call({ query: '', organization_name: ' ' });

    expect(answer.status, 'status for a blank organization_name').toBe(400);
    expect(namedErrors(answer.body), 'errors[] names it').toEqual([
      { parameter: 'organization_name', code: 'invalid_value' },
    ]);
  });

  // A person who names an organization in the search text can be offered that organization's services only.
  test('a text that names an organization says which one', async () => {
    const body = await api.search({ query: 'salvation army' });
    const named = body.notices?.find(
      (notice) => notice.code === 'organization_named',
    ) as { organization_name?: string } | undefined;

    expect(
      lettersOf(named?.organization_name),
      'the organization_named notice carries the name',
    ).toContain('salvationarmy');
  });

  // A caller does not get search engine internals in an answer unless it asks for them.
  // A person who types the full name of an organization wants its services
  // first. The bug: a county or town inside the name was read only as the
  // place, so other organizations came first and no filter was offered.
  for (const { name, place } of [
    { name: 'Thurston County Food Bank', place: 'county:53067' },
    { name: 'Snohomish County Legal Services', place: 'county:53061' },
  ]) {
    test(`an organization with its place in its name comes first: ${name}`, async () => {
      const body = await api.search({ query: name, limit: '10' });

      expect(
        body.location?.typed.filter((typed) => typed.used).map(({ id }) => id),
        'the place that the search uses',
      ).toEqual([place]);
      expect(
        body.results.slice(0, 3).map((hit) => hit.organization_name),
        'organizations of the first three results',
      ).toEqual([name, name, name]);
      expect(
        (body.notices ?? []).find((n) => n.code === 'organization_named'),
        'the organization that the answer offers as a filter',
      ).toMatchObject({ organization_name: name });
    });
  }

  test('the answer holds debug only with debug=true', async () => {
    const params = { query: 'food', limit: '5' };

    expect(
      Object.keys(await api.search(params)),
      'keys of a normal answer',
    ).not.toContain('debug');
    expect(
      (await api.search({ ...params, debug: 'true' })).debug,
      'debug when asked',
    ).toBeTruthy();
  });

  // A caller whose form sends empty fields, or one name twice, gets an answer and not an error.
  test('blank limit and page count as absent, and a repeated list name is accepted', async () => {
    const blank = await api.call({ query: 'food', limit: '', page: '' });
    const repeated = await api.call({
      query: 'food',
      needs: ['N-FOD-01', 'N-FOD-02'],
    });

    expect(blank.status, 'status for a blank limit and page').toBe(200);
    expect(blank.body.results.length, 'the default page size').toBe(25);
    expect(repeated.status, 'status for two needs parameters').toBe(200);
  });

  // A person in danger who also asks for food finds 911 and 988 in the first question the caller reads.
  test('the question with hotlines is the first question, also when the text holds a need', async () => {
    const body = await api.search({ query: 'food, i want to die' });

    expect(hotlineNumbers(body), 'hotlines of questions[0]').toEqual(
      expect.arrayContaining(HOTLINES),
    );
    expect(
      questions(body)
        .slice(1)
        .flatMap((_, i) => optionValues(body, i + 1))
        .filter((value) => value.startsWith('N-FOD')),
      'the food question comes after it',
    ).not.toEqual([]);
  });

  // A person in danger who also types their town still gets the danger question with 911 and 988 and a crisis service first, also after they pick the town.
  for (const text of [
    'dv help',
    'so alone nobody cares if i live',
    'unsafe at home',
    'मुझे मरना है',
  ]) {
    test(`a typed town does not hide the danger in "${text}"`, async () => {
      const query = `${text} in Tacoma`;
      const plain = await api.search({ query: text });
      const inTown = await api.search({ query });
      const picked = await api.search({
        query,
        region: 'place:5370000',
        town: 'off',
      });

      expect(questions(plain)[0]?.level, 'level without the town').toBe(1);
      for (const [name, body] of [
        ['with the town', inTown],
        ['after the town is picked', picked],
      ] as const) {
        expect(questions(body)[0]?.level, `danger level ${name}`).toBe(1);
        expect(hotlineNumbers(body), `hotlines ${name}`).toEqual(
          expect.arrayContaining(HOTLINES),
        );
        expect(
          leaders(body.results)[0]?.crisis_pin,
          `a crisis service is first ${name}`,
        ).toBe(true);
      }
    });
  }

  // A person who types their town, state and ZIP for an everyday need is not asked if they are in danger.
  for (const query of ['food in Tacoma, WA 98402', 'Tacoma, WA 98402']) {
    test(`a town with its ZIP asks no danger question: "${query}"`, async () => {
      const body = await api.search({ query });

      expect(body.results.length, 'the search has results').toBeGreaterThan(0);
      expect(
        questions(body).map((question) => question.kind),
        'kinds of the questions',
      ).not.toContain('emergency');
    });
  }

  // A caller that shows one question at a time asks about danger first, then the area, then the kind, then nothing.
  test('clarify=step gives one question per answer, danger first', async () => {
    const step = (params: Record<string, string>) =>
      api.search({ query: 'i feel hopeless', clarify: 'step', ...params });

    const danger = await step({});
    expect(questions(danger).length, 'one question first').toBe(1);
    expect(hotlineNumbers(danger), 'the first question is danger').toEqual(
      expect.arrayContaining(HOTLINES),
    );

    const area = await step({ crisis: 'no' });
    expect(questions(area).length, 'one question after "no"').toBe(1);
    expect(optionValues(area), 'the area question').toContain('N-FOD');

    const kind = await step({ crisis: 'no', needs: 'N-FOD' });
    expect(questions(kind).length, 'one question after the area').toBe(1);
    expect(optionValues(kind), 'the kind question').toContain('N-FOD-01');

    const done = await step({ crisis: 'no', needs: 'N-FOD-01' });
    expect(questions(done), 'no question after the kind').toEqual([]);
  });

  // A Korean speaker in danger reads the question and how soon in Korean, with the hotlines.
  test('a crisis text in Korean gets the how-soon question in Korean with hotlines', async () => {
    const body = await api.search({ query: '죽고 싶어요' }, { locale: 'ko' });
    const question = questions(body)[0] as
      | (NonNullable<DirectBody['questions']>[number] & { stem?: string })
      | undefined;
    const korean = /[가-힣]/;

    expect(hotlineNumbers(body), 'hotlines').toEqual(
      expect.arrayContaining(HOTLINES),
    );
    expect(question?.stem, 'the question is in Korean').toMatch(korean);
    expect(optionValues(body), 'the five choices of how soon').toEqual(
      HOW_SOON,
    );
    expect(
      (question?.options ?? [])
        .map((option) => (option as { label: string }).label)
        .filter((label) => !korean.test(label)),
      'choices not in Korean',
    ).toEqual([]);
  });

  // A partner who switches from Best to All keeps what they already read at the top.
  test('All starts with the Best services in the same order', async () => {
    const twoPages = async (cutoff: string) => {
      const params = {
        query: 'rent help',
        ...SEATTLE_POINT,
        limit: '25',
        relevance_cutoff: cutoff,
      };
      const first = await api.search({ ...params, page: '1' });
      const second = await api.search({ ...params, page: '2' });
      return {
        total: first.total_items,
        ids: ids(leaders([...first.results, ...second.results])),
      };
    };
    const best = await twoPages('on');
    const all = await twoPages('loose');

    expect(all.total, 'All holds more services than Best').toBeGreaterThan(
      best.total,
    );
    expect(best.ids.length, 'two pages of Best').toBe(50);
    expect(all.ids, 'All opens with Best, in order').toEqual(best.ids);
  });

  // A person with a rare need still sees some services, also weak matches, and not a near-empty list.
  for (const query of ['sign language interpreter', 'notary']) {
    test(`Best keeps at least 20 services for the rare text "${query}"`, async () => {
      const body = await api.search({
        query,
        limit: '100',
        followers_per_service: '0',
      });

      expect(body.relevance_cutoff, 'the list is Best').toBe('on');
      expect(body.results.length, 'services in Best').toBeGreaterThanOrEqual(
        20,
      );
    });
  }

  // A person who browses everything can reach the last service, past the ten thousandth.
  test('a blank statewide list answers past row 10,000 and to its last page without repeats', async () => {
    const page = async (number: number) =>
      api.search({ query: '', limit: '100', page: String(number) });
    const before = await page(100);
    const lastPage = Math.ceil(before.total_items / 100);
    expect(lastPage, 'the site has more than 10,100 services').toBeGreaterThan(
      101,
    );
    const past = await page(101);
    const last = await page(lastPage);

    expect(past.results.length, 'rows of page 101').toBe(100);
    expect(last.results.length, 'rows of the last page').toBe(
      before.total_items - (lastPage - 1) * 100,
    );
    expect(
      repeats(ids([...before.results, ...past.results, ...last.results])),
      'a location listed on two pages',
    ).toBe(0);
  });

  // A person looking for food gets services near them first; a far one does not climb over near ones, in the city or the country.
  for (const place of [
    { name: 'downtown Seattle', point: SEATTLE_POINT, top: 25, turns: 5 },
    {
      name: 'Forks',
      point: { lat: '47.9504', lng: '-124.3855' },
      top: 10,
      turns: 3,
    },
  ]) {
    test(`distance keeps far services out of the top ${place.top} for food in ${place.name}`, async () => {
      const from: LonLat = [Number(place.point.lng), Number(place.point.lat)];
      const params = {
        query: 'food',
        ...place.point,
        followers_per_service: '0',
      };
      const milesOf = (hits: Hit[]) =>
        hits.flatMap((hit) =>
          hit.lat != null && hit.lng != null
            ? [milesBetween(from, [hit.lng, hit.lat])]
            : [],
        );
      const nearest = milesOf(
        (await api.search({ ...params, sort: 'distance', limit: '20' }))
          .results,
      );
      const turningPoint = Math.min(50, Math.max(2, Math.max(...nearest)));
      const body = await api.search({ ...params, limit: String(place.top) });
      const listed = milesOf(body.results);

      expect(
        body.location?.selected.some((selected) => selected.used),
        'the search point is used',
      ).toBe(true);
      expect(
        listed.filter((miles) => miles <= turningPoint),
        'near services in the list',
      ).not.toEqual([]);

      expect(listed.length, 'services with a map point').toBeGreaterThan(0);
      expect(
        listed.filter((miles) => miles > place.turns * turningPoint),
        `miles of services farther than ${place.turns} turning points (${turningPoint.toFixed(1)} mi)`,
      ).toEqual([]);
    });
  }

  // A person types a word that few services use, such as "homebound", and wants the services that use it first.
  test('a rare word puts the services that hold it first', async () => {
    const top = await topFive('homebound');

    expect(top.length, 'services for "homebound"').toBe(5);
    expect(
      top.filter((hit) => !textOf(hit).includes('homebound')).map(nameOf),
      'services in the first 5 that do not hold "homebound"',
    ).toEqual([]);
  });

  // A person types a part of the name of an organization and wants that organization, not services with a like meaning.
  test('a part of an organization name puts that organization first', async () => {
    const top = await topFive('el centro');

    expect(top.length, 'services for "el centro"').toBe(5);
    expect(
      top
        .slice(0, 3)
        .filter((hit) => !hit.organization_name?.includes('El Centro'))
        .map(nameOf),
      'services of other organizations in the first 3 for "el centro"',
    ).toEqual([]);
  });
});
