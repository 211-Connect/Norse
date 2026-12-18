'use client';

import { Button, useForm, useFormFields } from '@payloadcms/ui';
import { useMemo, useState } from 'react';

import type {
  TopicSearch,
  TopicSource,
} from '@/app/(app)/features/landing-pages/lib/topicSources';

import { useTenantId } from '../../LandingPages/components/useTenantId';
import { useDirectorySources } from './useDirectorySources';

import '../../LandingPages/components/LandingTopicsField.css';
import './GuideSourcePicker.css';

type Tab = 'subtopic' | 'suggestion' | 'custom';

const TABS: { id: Tab; label: string }[] = [
  { id: 'subtopic', label: 'From topic cards' },
  { id: 'suggestion', label: 'From suggestions' },
  { id: 'custom', label: 'Custom query' },
];

const sourceKey = (kind: string, ref: string) => `${kind}:${ref}`;

type NewSource = {
  kind: 'subtopic' | 'suggestion' | 'custom';
  ref?: string;
  label: string;
  queryType: TopicSearch['queryType'];
  query: string;
};

const fieldState = (value: unknown) => ({
  value,
  initialValue: value,
  valid: true,
});

/**
 * "Add sources" under a guide section (docs/guides.md, Adding sources): the
 * same choices as Add topics on the Landing Pages tab. Each ticked subtopic
 * or suggestion becomes a source row holding a copy of its search; nothing
 * is saved until the template is.
 */
const GuideSourcePicker = ({ path }: { path: string }) => {
  // `sections.2.addSources` → `sections.2.sources`
  const sourcesPath = `${path.slice(0, path.lastIndexOf('.'))}.sources`;
  const { addFieldRow } = useForm();
  const tenantId = useTenantId();
  const { sources, error } = useDirectorySources(tenantId);
  const rows = useFormFields(([fields]) => {
    const count = fields[sourcesPath]?.rows?.length ?? 0;
    return Array.from({ length: count }, (_, i) => ({
      kind: fields[`${sourcesPath}.${i}.kind`]?.value as string | undefined,
      ref: fields[`${sourcesPath}.${i}.ref`]?.value as string | undefined,
    }));
  });

  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('subtopic');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [custom, setCustom] = useState({
    label: '',
    queryType: 'text' as TopicSearch['queryType'],
    query: '',
  });

  const added = useMemo(
    () =>
      new Set(
        rows
          .filter((row) => row.kind && row.kind !== 'custom' && row.ref)
          .map((row) => sourceKey(row.kind!, row.ref!)),
      ),
    [rows],
  );

  const append = (list: NewSource[]) => {
    list.forEach((source, i) =>
      addFieldRow({
        path: sourcesPath,
        schemaPath: 'sections.sources',
        rowIndex: rows.length + i,
        subFieldState: {
          kind: fieldState(source.kind),
          ref: fieldState(source.ref ?? null),
          label: fieldState(source.label),
          queryType: fieldState(source.queryType),
          query: fieldState(source.query),
        },
      }),
    );
  };

  const addSelected = () => {
    const chosen = (sources ?? []).filter(
      (s): s is TopicSource & { search: TopicSearch } =>
        Boolean(s.search) && selected.has(sourceKey(s.kind, s.ref)),
    );
    append(
      chosen.map((s) => ({
        kind: s.kind,
        ref: s.ref,
        label: s.label,
        queryType: s.search.queryType,
        query: s.search.query,
      })),
    );
    setSelected(new Set());
  };

  const addCustom = () => {
    if (!custom.label.trim() || !custom.query.trim()) return;
    append([
      {
        kind: 'custom',
        label: custom.label.trim(),
        queryType: custom.queryType,
        query: custom.query.trim(),
      },
    ]);
    setCustom({ label: '', queryType: 'text', query: '' });
  };

  if (!open) {
    return (
      <Button
        buttonStyle="secondary"
        size="small"
        onClick={() => setOpen(true)}
      >
        Add sources
      </Button>
    );
  }

  const toggle = (key: string) =>
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const visible = (sources ?? []).filter((s) => s.kind === tab);
  const groups = Array.from(new Set(visible.map((s) => s.group ?? '')));

  return (
    <div className="landing-topics__panel">
      <h4 className="landing-topics__subtitle">Add sources</h4>
      <p className="landing-topics__muted">
        Each source copies the search of a subtopic or suggestion. A section
        lists resources from all its sources, without duplicates.
      </p>
      <div className="landing-topics__tabs" role="tablist">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className="landing-topics__tab"
            onClick={() => setTab(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {error && <p className="landing-topics__error">{error}</p>}

      {tab === 'custom' ? (
        <div className="landing-topics__custom">
          <label>
            <span>Name</span>
            <input
              value={custom.label}
              placeholder="Food pantries"
              onChange={(e) => setCustom({ ...custom, label: e.target.value })}
            />
          </label>
          <label>
            <span>Search by</span>
            <select
              value={custom.queryType}
              onChange={(e) =>
                setCustom({
                  ...custom,
                  queryType: e.target.value as TopicSearch['queryType'],
                })
              }
            >
              <option value="text">Text</option>
              <option value="taxonomy">Taxonomy codes</option>
            </select>
          </label>
          <label className="landing-topics__wide">
            <span>
              {custom.queryType === 'taxonomy'
                ? 'Taxonomy codes, comma-separated'
                : 'Search text'}
            </span>
            <input
              value={custom.query}
              placeholder={
                custom.queryType === 'taxonomy'
                  ? 'BD-1800.2000, BD-1800.1900'
                  : 'food pantry'
              }
              onChange={(e) => setCustom({ ...custom, query: e.target.value })}
            />
          </label>
          <Button
            size="small"
            disabled={!custom.label.trim() || !custom.query.trim()}
            onClick={addCustom}
          >
            Add source
          </Button>
        </div>
      ) : sources === null ? (
        !error && <p className="landing-topics__muted">Loading…</p>
      ) : visible.length === 0 ? (
        <p className="landing-topics__muted">
          {tab === 'subtopic'
            ? 'This Resource Directory has no topic cards with subtopics.'
            : 'This Resource Directory has no search suggestions.'}
        </p>
      ) : (
        <>
          {groups.map((group) => (
            <fieldset key={group} className="landing-topics__group">
              {group && <legend>{group}</legend>}
              {visible
                .filter((s) => (s.group ?? '') === group)
                .map((source) => {
                  const key = sourceKey(source.kind, source.ref);
                  const isAdded = added.has(key);
                  const reason = isAdded ? undefined : source.disabledReason;
                  return (
                    <label
                      key={key}
                      className="landing-topics__option"
                      data-disabled={isAdded || Boolean(reason) || undefined}
                      title={isAdded ? 'Already in this section' : undefined}
                    >
                      <input
                        type="checkbox"
                        disabled={isAdded || Boolean(reason)}
                        checked={selected.has(key)}
                        onChange={() => toggle(key)}
                      />
                      <span>{source.label || '(no name)'}</span>
                      {isAdded && (
                        <span
                          className="landing-topics__added"
                          aria-label="Already in this section"
                        >
                          ✓
                        </span>
                      )}
                      {reason && (
                        <span className="landing-topics__reason">{reason}</span>
                      )}
                    </label>
                  );
                })}
            </fieldset>
          ))}
          <Button
            size="small"
            disabled={selected.size === 0}
            onClick={addSelected}
          >
            {`Add ${selected.size || ''} source${selected.size === 1 ? '' : 's'}`}
          </Button>
        </>
      )}
      <button
        type="button"
        className="landing-topics__select-all"
        onClick={() => setOpen(false)}
      >
        Close
      </button>
    </div>
  );
};

export default GuideSourcePicker;
