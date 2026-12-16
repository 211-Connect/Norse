export const addressLineSaysVirtual = (
  result: { virtual?: boolean | null; address?: string | null },
  showsAddress: boolean | undefined,
) => Boolean(showsAddress && result.virtual && !result.address);
