'use client';

import { useField } from '@payloadcms/ui';
import { useMemo, useState } from 'react';

import {
  BOT_CATALOG,
  BOT_CATEGORIES,
  BOT_POLICY_PRESETS,
  BOT_POLICY_PRESET_DESCRIPTIONS,
  BOT_POLICY_PRESET_LABELS,
  type BotCategoryId,
  type BotEntry,
  type BotOverride,
  type BotPolicyOverrides,
  type BotPolicyPreset,
  type ResolvedVerdict,
  botCategory,
  categoryVerdict,
  createBotVerdict,
  indexableRobotsRulesFor,
  parseBotPolicy,
  renderRobotsTxt,
  resolveBotVerdict,
} from '@/lib/bot-policy';

import './style.css';

/**
 * `tenants.seo.botPolicy` (docs/bot-policy.md): a preset, then a tree of
 * categories and bots, each Inherit / Allow / Deny. Stores only the
 * choices; every row shows the verdict it ends up with and why. Below the
 * tree, the effective policy: every bot's verdict and reason, and the
 * robots.txt it produces. Read-only for users who can't edit the field.
 */

type Choice = 'inherit' | BotOverride;

interface Props {
  path: string;
  field?: { label?: string };
  /** Set by Payload when the user can't edit the field. */
  readOnly?: boolean;
}

type VerdictFilter = 'all' | 'allow' | 'deny';

function cleaned(policy: BotPolicyOverrides): BotPolicyOverrides | null {
  const parsed = parseBotPolicy(policy);
  return Object.keys(parsed).length ? parsed : null;
}

function ChoiceControl({
  value,
  onChange,
  label,
  readOnly,
}: {
  value: Choice;
  onChange: (next: Choice) => void;
  label: string;
  readOnly: boolean;
}) {
  return (
    <div className="bot-policy__choice" role="radiogroup" aria-label={label}>
      {(['inherit', 'allow', 'deny'] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="radio"
          aria-checked={value === option}
          disabled={readOnly}
          className={`bot-policy__choice-option bot-policy__choice-option--${option}${value === option ? ' is-selected' : ''}`}
          onClick={() => onChange(option)}
        >
          {option === 'inherit'
            ? 'Inherit'
            : option === 'allow'
              ? 'Allow'
              : 'Deny'}
        </button>
      ))}
    </div>
  );
}

function VerdictBadge({
  resolved,
  muted,
}: {
  resolved: ResolvedVerdict;
  muted: boolean;
}) {
  return (
    <span
      className={`bot-policy__verdict bot-policy__verdict--${resolved.verdict}${muted ? ' is-muted' : ''}`}
      title={resolved.reason}
      data-testid="bot-policy-verdict"
    >
      {resolved.verdict === 'allow' ? 'Allowed' : 'Denied'}
    </span>
  );
}

function BotRow({
  entry,
  policy,
  onChange,
  readOnly,
}: {
  entry: BotEntry;
  policy: BotPolicyOverrides;
  onChange: (bot: string, choice: Choice) => void;
  readOnly: boolean;
}) {
  const resolved = resolveBotVerdict(policy, entry);
  const choice: Choice = policy.bots?.[entry.id] ?? 'inherit';
  return (
    <li className="bot-policy__bot" data-testid={`bot-policy-bot-${entry.id}`}>
      <div className="bot-policy__bot-main">
        <code className="bot-policy__bot-id">{entry.id}</code>
        {entry.robots.length > 0 && (
          <span className="bot-policy__robots" title="robots.txt user agent">
            {entry.robots.join(', ')}
          </span>
        )}
        {entry.arcjetCategories.map((c) => (
          <span key={c} className="bot-policy__tag">
            {c.replace('CATEGORY:', '').toLowerCase()}
          </span>
        ))}
        {entry.robotsOnly && (
          <span className="bot-policy__tag">robots.txt only</span>
        )}
      </div>
      {entry.note && <div className="bot-policy__note">{entry.note}</div>}
      <div className="bot-policy__bot-controls">
        <ChoiceControl
          value={choice}
          label={entry.id}
          onChange={(next) => onChange(entry.id, next)}
          readOnly={readOnly}
        />
        <VerdictBadge resolved={resolved} muted={choice === 'inherit'} />
        <span className="bot-policy__reason" data-testid="bot-policy-reason">
          {resolved.reason}
        </span>
      </div>
    </li>
  );
}

/** Every bot with its verdict and reason, read-only. */
function EffectiveList({
  policy,
  needle,
}: {
  policy: BotPolicyOverrides;
  needle: string;
}) {
  const [filter, setFilter] = useState<VerdictFilter>('deny');
  const rows = useMemo(
    () =>
      BOT_CATALOG.filter((entry) => matches(entry, needle))
        .map((entry) => ({ entry, resolved: resolveBotVerdict(policy, entry) }))
        .filter(
          ({ resolved }) => filter === 'all' || resolved.verdict === filter,
        ),
    [policy, needle, filter],
  );
  return (
    <div className="bot-policy__effective-list">
      <div
        className="bot-policy__choice"
        role="radiogroup"
        aria-label="Show bots"
      >
        {(['deny', 'allow', 'all'] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={filter === option}
            className={`bot-policy__choice-option${filter === option ? ' is-selected' : ''}`}
            onClick={() => setFilter(option)}
          >
            {option === 'deny'
              ? 'Denied'
              : option === 'allow'
                ? 'Allowed'
                : 'All'}
          </button>
        ))}
      </div>
      <table className="bot-policy__table">
        <thead>
          <tr>
            <th scope="col">Bot</th>
            <th scope="col">Category</th>
            <th scope="col">Verdict</th>
            <th scope="col">Why</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ entry, resolved }) => (
            <tr key={entry.id}>
              <td>
                <code>{entry.id}</code>
              </td>
              <td>{botCategory(entry.category).label}</td>
              <td>
                <VerdictBadge resolved={resolved} muted={false} />
              </td>
              <td className="bot-policy__reason">{resolved.reason}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 && <p className="bot-policy__hint">No bots.</p>}
    </div>
  );
}

/** The search box matches a bot's label or a robots.txt token. */
function matches(entry: BotEntry, needle: string): boolean {
  return (
    !needle ||
    entry.id.toLowerCase().includes(needle) ||
    entry.robots.some((r) => r.toLowerCase().includes(needle))
  );
}

export function BotPolicyField({ path, readOnly = false }: Props) {
  const { value, setValue } = useField<BotPolicyOverrides | null>({ path });
  const policy = useMemo(() => parseBotPolicy(value), [value]);
  const preset = policy.preset ?? 'default';
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<Set<BotCategoryId>>(new Set());
  const [showRobots, setShowRobots] = useState(false);
  const [showList, setShowList] = useState(false);

  const update = (next: BotPolicyOverrides) => setValue(cleaned(next));

  const setPreset = (next: BotPolicyPreset) =>
    update({ ...policy, preset: next });

  const setCategory = (id: BotCategoryId, choice: Choice) => {
    const categories = { ...policy.categories };
    if (choice === 'inherit') delete categories[id];
    else categories[id] = choice;
    update({ ...policy, categories });
  };

  const setBot = (id: string, choice: Choice) => {
    const bots = { ...policy.bots };
    if (choice === 'inherit') delete bots[id];
    else bots[id] = choice;
    update({ ...policy, bots });
  };

  const needle = query.trim().toLowerCase();
  const byCategory = useMemo(() => {
    const map = new Map<BotCategoryId, BotEntry[]>();
    for (const entry of BOT_CATALOG) {
      if (!matches(entry, needle)) continue;
      const list = map.get(entry.category) ?? [];
      list.push(entry);
      map.set(entry.category, list);
    }
    return map;
  }, [needle]);

  const verdictOf = useMemo(() => createBotVerdict(policy), [policy]);
  const summary = useMemo(() => {
    let allowed = 0;
    let denied = 0;
    for (const entry of BOT_CATALOG) {
      if (verdictOf(entry.id) === 'allow') allowed += 1;
      else denied += 1;
    }
    return { allowed, denied };
  }, [verdictOf]);
  const robotsTxt = useMemo(
    () => renderRobotsTxt(indexableRobotsRulesFor(verdictOf)),
    [verdictOf],
  );
  const overrides =
    Object.keys(policy.categories ?? {}).length +
    Object.keys(policy.bots ?? {}).length;

  const toggle = (id: BotCategoryId) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="field-type bot-policy" data-testid="bot-policy">
      <h3 className="bot-policy__title">Bots and crawlers</h3>
      <p className="bot-policy__intro">
        Which automated visitors may use this site. The same choice controls
        robots.txt (polite bots stay away) and bot protection (bots that ignore
        robots.txt get a 403). Unchanged rows follow our default, which we
        revise from traffic data.
      </p>

      <fieldset className="bot-policy__presets">
        <legend>Starting point</legend>
        {BOT_POLICY_PRESETS.map((id) => (
          <label key={id} className="bot-policy__preset">
            <input
              type="radio"
              name={`${path}-preset`}
              checked={preset === id}
              disabled={readOnly}
              onChange={() => setPreset(id)}
            />
            <span>
              <strong>{BOT_POLICY_PRESET_LABELS[id]}</strong>
              <span className="bot-policy__preset-description">
                {BOT_POLICY_PRESET_DESCRIPTIONS[id]}
              </span>
            </span>
          </label>
        ))}
      </fieldset>

      <div className="bot-policy__toolbar">
        <input
          type="search"
          className="bot-policy__search"
          placeholder="Find a bot (e.g. GPTBot, GOOGLE_CRAWLER)"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Find a bot"
        />
        {overrides > 0 && !readOnly && (
          <button
            type="button"
            className="bot-policy__reset"
            onClick={() => update({ preset: policy.preset })}
          >
            Clear {overrides} {overrides === 1 ? 'change' : 'changes'}
          </button>
        )}
      </div>

      <ul className="bot-policy__categories">
        {BOT_CATEGORIES.map((category) => {
          const bots = byCategory.get(category.id) ?? [];
          if (needle && bots.length === 0) return null;
          const resolved = categoryVerdict(policy, category.id);
          const choice: Choice = policy.categories?.[category.id] ?? 'inherit';
          const expanded = open.has(category.id) || Boolean(needle);
          const changedBots = bots.filter((b) => policy.bots?.[b.id]).length;
          return (
            <li key={category.id} className="bot-policy__category">
              <div className="bot-policy__category-head">
                <button
                  type="button"
                  className="bot-policy__expand"
                  aria-expanded={expanded}
                  onClick={() => toggle(category.id)}
                >
                  <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                  <span className="bot-policy__category-label">
                    {category.label}
                  </span>
                  <span className="bot-policy__count">
                    {bots.length}
                    {changedBots > 0 && `, ${changedBots} changed`}
                  </span>
                </button>
                <ChoiceControl
                  value={choice}
                  label={category.label}
                  onChange={(next) => setCategory(category.id, next)}
                  readOnly={readOnly}
                />
                <VerdictBadge
                  resolved={resolved}
                  muted={choice === 'inherit'}
                />
              </div>
              <p className="bot-policy__category-description">
                {category.description}
              </p>
              {expanded && (
                <ul className="bot-policy__bots">
                  {bots.map((entry) => (
                    <BotRow
                      key={entry.id}
                      entry={entry}
                      policy={policy}
                      onChange={setBot}
                      readOnly={readOnly}
                    />
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>

      <section className="bot-policy__effective" aria-label="Effective policy">
        <h4>Effective policy</h4>
        <p>
          {summary.allowed} bots allowed, {summary.denied} denied. Unidentified
          automation is denied unless you allow it above.
        </p>
        <button
          type="button"
          className="bot-policy__expand"
          aria-expanded={showList}
          onClick={() => setShowList((v) => !v)}
        >
          <span aria-hidden="true">{showList ? '▾' : '▸'}</span> Every bot, its
          verdict and why
        </button>
        {showList && <EffectiveList policy={policy} needle={needle} />}
        <button
          type="button"
          className="bot-policy__expand"
          aria-expanded={showRobots}
          onClick={() => setShowRobots((v) => !v)}
        >
          <span aria-hidden="true">{showRobots ? '▾' : '▸'}</span> robots.txt
          preview
        </button>
        {showRobots && (
          <pre
            className="bot-policy__robots-preview"
            data-testid="bot-policy-robots-preview"
          >
            {robotsTxt}
          </pre>
        )}
        <p className="bot-policy__hint">
          When “Hide this site from search engines” is on, or on staging,
          robots.txt disallows every crawler instead.
        </p>
      </section>
    </div>
  );
}

export default BotPolicyField;
