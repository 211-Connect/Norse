import type { TextFieldSingleValidation } from 'payload';

export const HOTLINE_NUMBER_MESSAGE =
  'Enter a phone number or short code, for example 988 or 1-800-799-7233.';

export function isValidHotlineNumber(value: string): boolean {
  const trimmed = value.trim();
  if (!/^\+?[0-9\s\-.()]+$/.test(trimmed)) {
    return false;
  }
  const digits = trimmed.replace(/\D/g, '').length;
  return digits >= 2 && digits <= 15;
}

export const validateHotlineNumber: TextFieldSingleValidation = (value) =>
  typeof value === 'string' && isValidHotlineNumber(value)
    ? true
    : HOTLINE_NUMBER_MESSAGE;

export const HOTLINE_LABEL_MESSAGE = 'Enter a name for this hotline.';

export const validateHotlineLabel: TextFieldSingleValidation = (value) =>
  typeof value === 'string' && value.trim() !== ''
    ? true
    : HOTLINE_LABEL_MESSAGE;
