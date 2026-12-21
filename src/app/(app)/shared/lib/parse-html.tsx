import parse from 'html-react-parser';

import { createLogger } from '@/lib/logger';

import { normalizeStructuredContent } from './html-helpers';

const log = createLogger('parse-html');

export function markdownLinksToHtml(text: string): string {
  if (!text) return '';
  return text.replace(
    /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_match, label, url) =>
      `<a className="text-custom-blue" href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`,
  );
}

export function linkifyHtml(text: string): string {
  if (!text) return '';

  const urlRegex = /((https?:\/\/|www\.)[^\s<>()]+[^\s<>().,;!?])/gi;

  return text
    .split(/(<a [^>]+>.*?<\/a>)/gi)
    .map((part) => {
      if (part.startsWith('<a ') && part.endsWith('</a>')) return part;
      return part.replace(urlRegex, (url) => {
        const href = url.startsWith('www.') ? `https://${url}` : url;
        return `<a className="text-custom-blue" href="${href}" target="_blank" rel="noopener noreferrer">${url}</a>`;
      });
    })
    .join('');
}

const VALID_TAG_NAME = /^[a-zA-Z][a-zA-Z0-9-]*$/;

export function escapeInvalidTags(text: string): string {
  return text.replace(/<(\/?)([^\s>/]+)/g, (match, slash, name) =>
    VALID_TAG_NAME.test(name) || name.startsWith('!') || name.startsWith('?')
      ? match
      : `&lt;${slash}${name}`,
  );
}

export function parseHtml(
  html: string,
  config?: { parseLineBreaks?: boolean },
) {
  if (!html || typeof html !== 'string') return false;

  html = normalizeStructuredContent(html);
  html = markdownLinksToHtml(html);
  html = linkifyHtml(html);
  html = escapeInvalidTags(html);

  if (config?.parseLineBreaks) {
    html = html.replace(/\n/g, '<br />');
  }

  try {
    return parse(`<div class="parsed-html-content">${html}</div>`);
  } catch (e) {
    log.error({ err: e }, 'failed to parse HTML', { html });
    return html;
  }
}
