'use client';

import { Button, useForm, useFormFields } from '@payloadcms/ui';

import { sourceStatus } from '@/app/(app)/features/landing-pages/lib/topicSources';

import { useTenantId } from '../../LandingPages/components/useTenantId';
import { useDirectorySources } from './useDirectorySources';

import '../../LandingPages/components/LandingTopicFields.css';

/**
 * Warns when the subtopic or suggestion a guide source was copied from
 * changed or is gone, like a landing page topic's. Nothing changes by
 * itself; "Re-copy from source" updates the row, to be saved.
 */
const GuideSourceStatus = ({ path }: { path: string }) => {
  // `sections.0.sources.1.status` → `sections.0.sources.1`
  const row = path.slice(0, path.lastIndexOf('.'));
  const { dispatchFields, setModified } = useForm();
  const form = useFormFields(([fields]) => {
    const value = (name: string) =>
      fields[`${row}.${name}`]?.value as string | null | undefined;
    return {
      kind: value('kind'),
      ref: value('ref'),
      label: value('label'),
      queryType: value('queryType'),
      query: value('query'),
    };
  });
  const tenantId = useTenantId();
  const tracked = Boolean(form.kind && form.kind !== 'custom');
  const { sources } = useDirectorySources(tracked ? tenantId : null);

  if (!tracked || !sources) return null;

  const noun = form.kind === 'subtopic' ? 'topic-card subtopic' : 'suggestion';
  const status = sourceStatus(
    {
      source: {
        kind: form.kind as 'subtopic',
        ref: form.ref,
        label: form.label,
      },
      search: { queryType: form.queryType, query: form.query },
    },
    sources,
  );

  if (status.state === 'missing') {
    return (
      <p className="landing-topic-note landing-topic-note--warn">
        The {noun} this search was copied from no longer exists or has no
        search. The guide keeps using the copy below.
      </p>
    );
  }
  // Only the search matters here: the label is for editors.
  if (status.state !== 'changed' || !status.what.includes('search')) {
    return null;
  }

  const recopy = () => {
    const { source } = status;
    const update = (name: string, value: string) =>
      dispatchFields({ type: 'UPDATE', path: `${row}.${name}`, value });
    update('queryType', source.search!.queryType);
    update('query', source.search!.query);
    update('label', source.label);
    setModified(true);
  };

  return (
    <div className="landing-topic-note landing-topic-note--warn">
      <p>
        This search differs from the {noun} &ldquo;{status.source.label}
        &rdquo; it was copied from (
        {status.source.search!.queryType === 'taxonomy' ? 'codes' : 'text'}{' '}
        &ldquo;{status.source.search!.query}&rdquo;). The guide uses the search
        below.
      </p>
      <Button buttonStyle="secondary" size="small" onClick={recopy}>
        Re-copy from source
      </Button>
    </div>
  );
};

export default GuideSourceStatus;
