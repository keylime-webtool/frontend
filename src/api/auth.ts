import apiClient from './client';

/** Authorization redirect that starts the OIDC flow at the identity provider. */
export interface AuthLoginResponse {
  redirect_url: string;
}

/** Session token issued by the auth endpoints (SR-010). */
export interface AuthTokenResponse {
  access_token: string;
  expires_in: number;
}

export interface AuthCodeExchangeParams {
  code: string;
  state: string;
}

export const authApi = {
  /** SR-001: initiates the OIDC login flow. */
  login() {
    return apiClient.post<AuthLoginResponse>('/auth/login');
  },

  /** Exchanges the OIDC authorization code for a session token. */
  exchangeCode(params: AuthCodeExchangeParams) {
    return apiClient.post<AuthTokenResponse>('/auth/callback', params);
  },

  /** SR-010: refresh rotation that extends the session without re-login. */
  refreshToken() {
    return apiClient.post<AuthTokenResponse>('/auth/refresh');
  },

  /** SR-011: revokes the session server-side. */
  logout() {
    return apiClient.post<null>('/auth/logout');
  },
};
