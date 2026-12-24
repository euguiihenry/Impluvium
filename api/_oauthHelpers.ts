/**
 * Pure OAuth 2.1 + PKCE S256 + MCP Metadata helpers (Clean Architecture + Security by Design).
 * Zero HTTP or database dependencies; 100% unit-testable.
 */

import crypto from 'node:crypto';

const ALLOWED_REDIRECT_HOST_PATTERNS: RegExp[] = [
  /^gemini\.google\.com$/i,
  /^[a-z0-9-]+\.google\.com$/i,
  /^[a-z0-9-]+\.cloud\.google\.com$/i,
  /^[a-z0-9-]+\.googleusercontent\.com$/i,
  /^claude\.ai$/i,
  /^chatgpt\.com$/i,
  /^vscode\.dev$/i,
];

/**
 * Strictly validates OAuth redirect_uri to prevent Open Redirect / Auth Code theft.
 * Allows HTTPS only on trusted AI/MCP hosts, plus localhost/127.0.0.1 for local MCP clients.
 */
export function isAllowedRedirectUri(rawUri: string): boolean {
  if (!rawUri || rawUri.length > 1024) return false;
  let parsed: URL;
  try {
    parsed = new URL(rawUri);
  } catch {
    return false;
  }

  // Never allow fragments in OAuth 2.1 redirect URIs (RFC 6749 §3.1.2)
  if (parsed.hash) return false;

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host === '127.0.0.1') {
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  }

  if (parsed.protocol !== 'https:') return false;
  return ALLOWED_REDIRECT_HOST_PATTERNS.some((re) => re.test(host));
}

/**
 * Computes RFC 7636 PKCE S256 code_challenge from a code_verifier.
 */
export function computePkceS256Challenge(codeVerifier: string): string {
  return crypto
    .createHash('sha256')
    .update(codeVerifier, 'utf8')
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

/**
 * Validates RFC 7636 code_verifier syntax (43..128 unreserved chars).
 */
export function isValidCodeVerifier(verifier: string): boolean {
  return /^[A-Za-z0-9\-._~]{43,128}$/.test(verifier);
}

export function sha256Hex(input: string): string {
  return crypto.createHash('sha256').update(input, 'utf8').digest('hex');
}

export function buildProtectedResourceMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    resource: `${cleanOrigin}/api/mcp`,
    authorization_servers: [cleanOrigin],
    scopes_supported: ['read', 'read_write'],
    bearer_methods_supported: ['header'],
    resource_name: 'Impluvium MCP Server',
  };
}

export function buildAuthorizationServerMetadata(origin: string) {
  const cleanOrigin = origin.replace(/\/+$/, '');
  return {
    issuer: cleanOrigin,
    authorization_endpoint: `${cleanOrigin}/oauth/authorize`,
    token_endpoint: `${cleanOrigin}/api/oauth?action=token`,
    registration_endpoint: `${cleanOrigin}/api/oauth?action=register`,
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code'],
    code_challenge_methods_supported: ['S256'],
    token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
    scopes_supported: ['read', 'read_write'],
  };
}
