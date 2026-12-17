/**
 * Stands in for the Site's "SEO Settings" group on deployments where search
 * engines are shut out (see `seoSettingsAvailable`).
 */
export default function SeoSettingsUnavailable() {
  return (
    <div className="field-type" style={{ marginBottom: 'var(--base)' }}>
      <h3 style={{ margin: '0 0 calc(var(--base) / 2)' }}>SEO Settings</h3>
      <p style={{ margin: 0, color: 'var(--theme-elevation-600)' }}>
        SEO settings are available in production only; dev sites are protected
        by email one-time code authorization.
      </p>
    </div>
  );
}
