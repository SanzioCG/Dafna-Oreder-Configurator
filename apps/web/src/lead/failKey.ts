import type { SubmitErrorCode } from './api';

/** the message of a failed submission (contact screen and the website's short form) */
export const failKey = (code: SubmitErrorCode) =>
  code === 'network' ||
  code === 'timeout' ||
  code === 'rate_limited' ||
  code === 'invalid_configuration'
    ? `contact.fail.${code}`
    : 'contact.fail.generic';
