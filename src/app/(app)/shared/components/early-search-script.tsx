import { earlySearchScript } from '../lib/early-search';

export function EarlySearchScript({ nonce }: { nonce?: string }) {
  return (
    <script
      id="early-search-script"
      nonce={nonce}
      dangerouslySetInnerHTML={{ __html: earlySearchScript }}
    />
  );
}
