export function heroImageSrc(
  heroUrl: string | null | undefined,
): string | null {
  const src = heroUrl?.trim();
  return src ? src : null;
}
