import { describe, it, expect } from 'vitest';
import { apiErrorMessage } from '../apiErrors';

describe('apiErrorMessage', () => {
  it('extracts the message from the backend error envelope', () => {
    const error = {
      response: {
        data: { success: false, error: { code: 'BAD_REQUEST', message: 'policy name must not be empty' } },
      },
    };
    expect(apiErrorMessage(error, 'fallback')).toBe('policy name must not be empty');
  });

  it('supports a plain string error field', () => {
    expect(apiErrorMessage({ response: { data: { error: 'boom' } } }, 'fallback')).toBe('boom');
  });

  it('falls back to a top-level message when the envelope has no error field', () => {
    expect(apiErrorMessage({ response: { data: { message: 'gateway timeout' } } }, 'fallback'))
      .toBe('gateway timeout');
  });

  it('falls back to the generic message when the backend is unreachable', () => {
    expect(apiErrorMessage({ message: 'Network Error' }, 'Creating the policy failed.'))
      .toBe('Creating the policy failed.');
  });

  it('falls back to the generic message for non-object error shapes', () => {
    expect(apiErrorMessage(null, 'fallback')).toBe('fallback');
    expect(apiErrorMessage('string error', 'fallback')).toBe('fallback');
  });
});
