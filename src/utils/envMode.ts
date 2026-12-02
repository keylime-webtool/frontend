export const ENV_DEFAULTS = {
  mock: { backend: 'http://localhost:8080', verifier: 'http://localhost:3000', registrar: 'http://localhost:3001' },
  production: { backend: 'http://localhost:8080', verifier: 'https://localhost:8881', registrar: 'https://localhost:8891' },
} as const;

export type EnvMode = 'mock' | 'production';

export function detectEnvMode(backend: string, verifier: string, registrar: string): EnvMode {
  if (
    backend === ENV_DEFAULTS.mock.backend &&
    verifier === ENV_DEFAULTS.mock.verifier &&
    registrar === ENV_DEFAULTS.mock.registrar
  ) return 'mock';
  return 'production';
}
