interface ApiErrorEnvelope {
  error?: {
    code?: string;
    message?: string;
  };
}

interface AxiosLikeError {
  response?: {
    status?: number;
    data?: ApiErrorEnvelope;
  };
  message?: string;
}

/**
 * Extracts the human-readable message from the backend error envelope
 * (`{ success, data, error: { code, message } }`). Falls back to a
 * generic message when the payload does not carry one (e.g. the backend
 * is down and axios produced a network error).
 */
export function extractApiErrorMessage(error: unknown, fallback: string): string {
  const axiosError = error as AxiosLikeError | null;
  const status = axiosError?.response?.status;
  const message = axiosError?.response?.data?.error?.message;

  if (status === 404) {
    return message ?? 'Agent not found on the verifier';
  }
  return message ?? axiosError?.message ?? fallback;
}
