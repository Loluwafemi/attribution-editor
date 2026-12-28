export const API_KEY_SCOPES = [
  'render:write',
  'assets:read',
  'projects:write',
  'tickers:write',
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];
