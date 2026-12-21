import { v2ParamValue } from './v2-request';

export const V2_MAX_QUERY_LENGTH = 500;

export const V2_QUERY_TOO_LONG_TEXT = `Please shorten your search to ${V2_MAX_QUERY_LENGTH} characters.`;

export const V2_QUERY_AT_LIMIT_TEXT = `You reached the limit of ${V2_MAX_QUERY_LENGTH} characters.`;

export const isV2QueryTooLong = (
  params: Pick<URLSearchParams, 'get'>,
): boolean =>
  (v2ParamValue(params, 'query') ?? '').length > V2_MAX_QUERY_LENGTH;
