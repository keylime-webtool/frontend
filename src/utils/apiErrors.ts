/**
 * Extracts the human-readable message from a backend error response.
 *
 * Failed requests keep the raw response envelope
 * `{ success, error: { code, message } }` (the axios interceptor only
 * unwraps successful ones), so the message lives at
 * `error.response.data.error.message`. Anything else — a stopped
 * backend, a network failure, a malformed body — falls back to the
 * provided generic message so the user is never left with a silent
 * no-op.
 */
export function apiErrorMessage(error: unknown, fallback: string): string {
  const response = (error as { response?: { data?: unknown } } | null)?.response?.data;
  if (typeof response !== 'object' || response === null) return fallback;
  const { error: errorField, message } = response as {
    error?: { message?: string } | string;
    message?: string;
  };
  if (typeof errorField === 'string' && errorField) return errorField;
  if (typeof errorField === 'object' && errorField?.message) return errorField.message;
  return message || fallback;
}
