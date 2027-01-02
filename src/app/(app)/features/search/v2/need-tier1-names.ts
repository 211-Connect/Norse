// Hand-written short tier-1 names (Lucas 2026-12-10) for tabs and chips; one word where possible.
type OwnWords = { en: string; es: string };

const TIER1_WORDS: ReadonlyMap<string, OwnWords> = new Map([
  ['N-HOU', { en: 'Housing', es: 'Vivienda' }],
  ['N-FOD', { en: 'Food', es: 'Comida' }],
  ['N-MON', { en: 'Money', es: 'Dinero' }],
  ['N-ESS', { en: 'Household Items', es: 'Artículos básicos' }],
  ['N-COM', { en: 'Phone & Internet', es: 'Teléfono' }],
  ['N-HLT', { en: 'Health', es: 'Salud' }],
  ['N-DLC', { en: 'Daily Care', es: 'Cuidado' }],
  ['N-MHS', { en: 'Mental Health', es: 'Salud mental' }],
  ['N-SAF', { en: 'Safety', es: 'Seguridad' }],
  ['N-REL', { en: 'Family & Community', es: 'Comunidad' }],
  ['N-WRK', { en: 'Work', es: 'Trabajo' }],
  ['N-LRN', { en: 'Learning', es: 'Estudios' }],
  ['N-TRN', { en: 'Transportation', es: 'Transporte' }],
  ['N-LEG', { en: 'Legal', es: 'Legal' }],
  ['N-ACC', { en: 'Finding Help', es: 'Orientación' }],
  ['N-DIS', { en: 'Disaster', es: 'Desastres' }],
]);

const tier1NamesIn = (locale: keyof OwnWords): ReadonlyMap<string, string> =>
  new Map([...TIER1_WORDS].map(([code, words]) => [code, words[locale]]));

export const NEED_TIER1_NAMES = tier1NamesIn('en');

const SHORT_AREA_NAMES: ReadonlyMap<
  string,
  ReadonlyMap<string, string>
> = new Map([
  ['en', NEED_TIER1_NAMES],
  ['es', tier1NamesIn('es')],
]);

const shortAreaNamesIn = (language: string): ReadonlyMap<string, string> =>
  SHORT_AREA_NAMES.get(language.slice(0, 2)) ?? new Map();

export const tabNamesOf = (
  needLabels: ReadonlyMap<string, string>,
  apiNames: Readonly<Record<string, string>> | undefined,
  language: string,
): ReadonlyMap<string, string> =>
  new Map([
    ...NEED_TIER1_NAMES,
    ...Object.entries(apiNames ?? {}),
    ...needLabels,
    ...shortAreaNamesIn(language),
  ]);

const AREA_QUESTION_ID = /^(?:area|broaden):(N-[A-Z]{3})/;

type KeyedQuestion = { id: string; kind?: string; about?: string | null };

const areaCodeOf = (q: KeyedQuestion): string | undefined => {
  if (!q.kind) return AREA_QUESTION_ID.exec(q.id)?.[1];
  if (q.kind !== 'area' && q.kind !== 'broaden') return undefined;
  return q.about?.slice(0, 5);
};

export function withShortAreaName(
  question: KeyedQuestion & { text: string },
  displayName: (code: string) => string | undefined,
  language: string,
): string {
  const code = areaCodeOf(question);
  const short = code ? shortAreaNamesIn(language).get(code) : undefined;
  const full = code ? displayName(code) : undefined;
  if (!short || !full || !question.text.includes(full)) return question.text;
  return question.text.replace(full, () => short);
}

export function shortTitleOf(
  question: KeyedQuestion,
  isUrgency: boolean,
  language: string,
): { key: string; fallback: string; area?: string } | undefined {
  if (isUrgency) {
    return { key: 'v2_strip_how_soon', fallback: 'How soon?' };
  }
  if ((question.kind ?? question.id.split(':')[0]) === 'broaden') {
    return { key: 'v2_strip_anything_else', fallback: 'Anything else?' };
  }
  const code = areaCodeOf(question);
  const name = code ? shortAreaNamesIn(language).get(code) : undefined;
  if (!name) return undefined;
  return {
    key: 'v2_strip_which_help',
    fallback: 'Which {{area}} help?',
    area: name.toLowerCase(),
  };
}

/** Answers whose own wording replaces the API's name everywhere they show. */
const NEED_ANSWER_NAMES: ReadonlyMap<string, OwnWords> = new Map([
  ['N-FOD-01', { en: "Can't afford food", es: 'No puedo pagar comida' }],
]);

export function answerLabelWithOverrides(
  option: { value?: string; label: string },
  language: string,
): string {
  const own = NEED_ANSWER_NAMES.get(option.value ?? '');
  const locale = language.slice(0, 2);
  return locale === 'en' || locale === 'es'
    ? (own?.[locale] ?? option.label)
    : option.label;
}

export const NEED_TIER2_SHORT_NAMES: ReadonlyMap<
  string,
  { en: string; es: string }
> = new Map([
  ['N-HOU-01', { en: 'Shelter tonight', es: 'Refugio hoy' }],
  ['N-HOU-02', { en: 'Keeping home', es: 'Conservar vivienda' }],
  ['N-HOU-03', { en: 'Home repairs', es: 'Reparaciones' }],
  ['N-HOU-04', { en: 'Finding housing', es: 'Buscar vivienda' }],
  ['N-HOU-05', { en: 'Utility bills', es: 'Luz y calefacción' }],
  ['N-FOD-01', NEED_ANSWER_NAMES.get('N-FOD-01')!],
  ['N-FOD-02', { en: 'Food stamps', es: 'Cupones' }],
  ['N-FOD-03', { en: 'Special food', es: 'Comida especial' }],
  ['N-FOD-04', { en: 'Getting meals', es: 'Recibir comidas' }],
  ['N-FOD-05', { en: 'Drinking water', es: 'Agua potable' }],
  ['N-FOD-06', { en: 'Healthy food', es: 'Comida sana' }],
  ['N-MON-01', { en: 'Cash for basics', es: 'Efectivo básico' }],
  ['N-MON-02', { en: "Can't work", es: 'No puedo trabajar' }],
  ['N-MON-03', { en: 'Benefits', es: 'Beneficios' }],
  ['N-MON-04', { en: 'Debt help', es: 'Deudas' }],
  ['N-MON-05', { en: 'Taxes', es: 'Impuestos' }],
  ['N-ESS-01', { en: 'Clothes', es: 'Ropa' }],
  ['N-ESS-02', { en: 'Furniture', es: 'Muebles' }],
  ['N-ESS-03', { en: 'Hygiene items', es: 'Higiene' }],
  ['N-ESS-04', { en: 'School & work gear', es: 'Escuela y trabajo' }],
  ['N-COM-01', { en: 'Phone', es: 'Teléfono' }],
  ['N-COM-02', { en: 'Internet', es: 'Internet' }],
  ['N-COM-03', { en: 'Computer', es: 'Computadora' }],
  ['N-HLT-01', { en: 'Doctor', es: 'Médico' }],
  ['N-HLT-02', { en: 'Insurance', es: 'Seguro' }],
  ['N-HLT-03', { en: 'Medicine', es: 'Medicinas' }],
  ['N-HLT-04', { en: 'Medical bills', es: 'Cuentas médicas' }],
  ['N-HLT-05', { en: 'Teeth, eyes, ears', es: 'Dientes, ojos, oídos' }],
  ['N-HLT-06', { en: 'Pregnancy', es: 'Embarazo' }],
  ['N-HLT-07', { en: 'Checkups', es: 'Chequeos' }],
  ['N-HLT-08', { en: 'End of life', es: 'Final de vida' }],
  ['N-HLT-09', { en: 'Health info', es: 'Información' }],
  ['N-DLC-01', { en: 'Everyday care', es: 'Cuidado diario' }],
  ['N-DLC-02', { en: 'Day care', es: 'Guardería' }],
  ['N-DLC-03', { en: 'Assisted living', es: 'Vivienda asistida' }],
  ['N-DLC-04', { en: 'Equipment', es: 'Equipo médico' }],
  ['N-DLC-05', { en: 'Caregiving', es: 'Cuidadores' }],
  ['N-DLC-06', { en: 'Pet help', es: 'Mascotas' }],
  ['N-MHS-01', { en: 'Counseling', es: 'Consejería' }],
  ['N-MHS-02', { en: 'Grief, stress', es: 'Duelo, estrés' }],
  ['N-MHS-03', { en: 'Alcohol, drugs', es: 'Alcohol, drogas' }],
  ['N-SAF-01', { en: 'Abuse safety', es: 'Maltrato' }],
  ['N-SAF-02', { en: 'Child safety', es: 'Menores' }],
  ['N-SAF-03', { en: 'Adult abuse', es: 'Abuso a mayores' }],
  ['N-SAF-04', { en: 'Sexual assault', es: 'Agresión sexual' }],
  ['N-SAF-05', { en: 'Crime, threats', es: 'Delitos, amenazas' }],
  ['N-SAF-06', { en: 'Scams', es: 'Estafas' }],
  ['N-REL-01', { en: 'Family problems', es: 'Familia' }],
  ['N-REL-02', { en: 'Parenting', es: 'Crianza' }],
  ['N-REL-03', { en: 'Loneliness', es: 'Soledad' }],
  ['N-REL-04', { en: 'Activities', es: 'Actividades' }],
  ['N-WRK-01', { en: 'Finding work', es: 'Buscar empleo' }],
  ['N-WRK-02', { en: 'Job problems', es: 'Problemas laborales' }],
  ['N-WRK-03', { en: 'Small business', es: 'Negocio' }],
  ['N-LRN-01', { en: "Child's school", es: 'Escuela' }],
  ['N-LRN-02', { en: 'Reading, GED', es: 'Lectura, GED' }],
  ['N-LRN-03', { en: 'Learning English', es: 'Aprender inglés' }],
  ['N-LRN-04', { en: 'Job training', es: 'Capacitación' }],
  ['N-LRN-05', { en: 'Tech skills', es: 'Tecnología' }],
  ['N-TRN-01', { en: 'Rides', es: 'Transporte' }],
  ['N-TRN-02', { en: 'Car problems', es: 'Auto' }],
  ['N-TRN-03', { en: 'Trip back home', es: 'Viaje a casa' }],
  ['N-TRN-04', { en: 'Moving', es: 'Mudanza' }],
  ['N-LEG-01', { en: 'Advice or lawyer', es: 'Asesoría o abogado' }],
  ['N-LEG-02', { en: 'Eviction', es: 'Desalojo' }],
  ['N-LEG-03', { en: 'Discrimination', es: 'Discriminación' }],
  ['N-LEG-04', { en: 'Immigration', es: 'Inmigración' }],
  ['N-LEG-05', { en: 'Court, reentry', es: 'Corte y reinserción' }],
  ['N-LEG-06', { en: 'ID, papers', es: 'Documentos' }],
  ['N-LEG-07', { en: 'Wills, POA', es: 'Testamentos' }],
  ['N-LEG-08', { en: 'Voting, jury', es: 'Votar y jurado' }],
  ['N-ACC-01', { en: 'Language help', es: 'Idiomas' }],
  ['N-ACC-02', { en: 'Guidance', es: 'Orientación' }],
  ['N-DIS-01', { en: 'Disaster help', es: 'Desastres' }],
]);

export function shortOptionName(
  option: { value?: string; label: string },
  language: string,
): string {
  const locale = language.slice(0, 2);
  if (locale !== 'en' && locale !== 'es') return option.label;
  return (
    NEED_TIER2_SHORT_NAMES.get(option.value ?? '')?.[locale] ??
    shortAreaNamesIn(locale).get(option.value ?? '') ??
    option.label
  );
}
