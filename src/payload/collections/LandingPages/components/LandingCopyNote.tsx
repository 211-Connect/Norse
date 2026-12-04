'use client';

import { useAuth } from '@payloadcms/ui';

import type { User } from '@/payload/payload-types';

import type { CopyScope } from '../copyFields';
import { isSuperAdmin } from '../../Users/access/roles';
import './LandingCopyFields.css';

const SUPPORT_EMAIL = 'support@connect211.com';

const HELP: Record<CopyScope, string> = {
  template:
    'Used by every page unless its topic sets its own. Variables: {topic}, {location}, {state}, {name}, {phone}, {email}. Empty fields use the built-in text for the language. Other languages are translated automatically from English.',
  topic:
    'Overrides the Resource Directory template for every page of this topic. Leave empty to use the template.',
};

const MANAGED: Record<CopyScope, string> = {
  template: 'The titles, descriptions and headings of your landing pages',
  topic: "This topic's titles, descriptions and headings",
};

/**
 * Above the copy fields: how they work, for super-admins, who edit them;
 * for everyone else, who sees only the preview, who to ask for a change.
 */
const LandingCopyNote = ({ scope }: { scope: CopyScope }) => {
  const { user } = useAuth<User>();
  if (isSuperAdmin(user ?? null)) {
    return <p className="landing-copy-note">{HELP[scope]}</p>;
  }
  return (
    <p className="landing-copy-note">
      {MANAGED[scope]} are set by Connect211 to help people find your services
      in search engines. The preview below shows how a page looks. Changing this
      text can hurt how well your pages rank, so changes go through our team: to
      request one, email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>
      .
    </p>
  );
};

export default LandingCopyNote;
