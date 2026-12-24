import { describe, expect, it } from 'vitest';
import {
  buildAuthorizationServerMetadata,
  buildProtectedResourceMetadata,
  computePkceS256Challenge,
  isAllowedRedirectUri,
  isValidCodeVerifier,
  sha256Hex,
} from '../api/_oauthHelpers';
import {
  isAllowedOAuthRedirectUri,
  parseAndValidateOAuthParams,
} from '../src/lib/oauthClient';

describe('MCP OAuth 2.1 + PKCE S256 security helpers', () => {
  describe('isAllowedRedirectUri (backend & frontend parity)', () => {
    const allowed = [
      'https://gemini.google.com/oauth/callback',
      'https://vertexaisearch.cloud.google.com/oauth-redirect',
      'https://assistant.google.com/cb',
      'https://app.googleusercontent.com/callback',
      'https://claude.ai/api/mcp/auth_callback',
      'https://chatgpt.com/connector_platform_oauth_redirect',
      'https://vscode.dev/redirect',
      'http://localhost:3000/callback',
      'http://127.0.0.1:8787/cb',
      'https://localhost:5173/cb',
    ];

    const blocked = [
      '',
      'not-a-url',
      'https://evil.com/steal',
      'https://google.com.evil.com/steal',
      'https://evil-google.com/steal',
      'http://gemini.google.com/oauth/callback', // HTTP non-localhost
      'javascript:alert(1)',
      'data:text/html,<script>alert(1)</script>',
      'https://gemini.google.com/cb#fragment', // RFC 6749 §3.1.2 forbids fragments
      `https://gemini.google.com/${'a'.repeat(1050)}`, // > 1024 chars
    ];

    for (const uri of allowed) {
      it(`allows trusted URI: ${uri}`, () => {
        expect(isAllowedRedirectUri(uri)).toBe(true);
        expect(isAllowedOAuthRedirectUri(uri)).toBe(true);
      });
    }

    for (const uri of blocked) {
      it(`blocks untrusted/malformed URI: ${uri.slice(0, 60)}`, () => {
        expect(isAllowedRedirectUri(uri)).toBe(false);
        expect(isAllowedOAuthRedirectUri(uri)).toBe(false);
      });
    }
  });

  describe('PKCE S256 (RFC 7636 Appendix B test vector)', () => {
    it('matches the official RFC 7636 S256 vector', () => {
      const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
      const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
      expect(isValidCodeVerifier(verifier)).toBe(true);
      expect(computePkceS256Challenge(verifier)).toBe(expectedChallenge);
    });

    it('rejects invalid code_verifier lengths and characters', () => {
      expect(isValidCodeVerifier('short')).toBe(false);
      expect(isValidCodeVerifier('a'.repeat(42))).toBe(false);
      expect(isValidCodeVerifier('a'.repeat(43))).toBe(true);
      expect(isValidCodeVerifier('a'.repeat(128))).toBe(true);
      expect(isValidCodeVerifier('a'.repeat(129))).toBe(false);
      expect(isValidCodeVerifier(`${'a'.repeat(40)} space`)).toBe(false);
    });

    it('hashes consistently with sha256Hex', () => {
      expect(sha256Hex('abc')).toBe(
        'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
      );
    });
  });

  describe('RFC 9728 / RFC 8414 metadata builders', () => {
    it('builds valid protected resource and authorization server metadata', () => {
      const resource = buildProtectedResourceMetadata('https://impluvium.vercel.app/');
      expect(resource.resource).toBe('https://impluvium.vercel.app/api/mcp');
      expect(resource.authorization_servers).toEqual(['https://impluvium.vercel.app']);
      expect(resource.bearer_methods_supported).toEqual(['header']);

      const authServer = buildAuthorizationServerMetadata('https://impluvium.vercel.app/');
      expect(authServer.issuer).toBe('https://impluvium.vercel.app');
      expect(authServer.authorization_endpoint).toBe(
        'https://impluvium.vercel.app/oauth/authorize'
      );
      expect(authServer.token_endpoint).toBe(
        'https://impluvium.vercel.app/api/oauth?action=token'
      );
      expect(authServer.registration_endpoint).toBe(
        'https://impluvium.vercel.app/api/oauth?action=register'
      );
      expect(authServer.code_challenge_methods_supported).toEqual(['S256']);
    });
  });

  describe('parseAndValidateOAuthParams (frontend consent guard)', () => {
    const validChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

    it('accepts a valid PKCE S256 authorization request', () => {
      const res = parseAndValidateOAuthParams(
        `?response_type=code&client_id=gemini-web&redirect_uri=${encodeURIComponent(
          'https://vertexaisearch.cloud.google.com/oauth-redirect'
        )}&code_challenge=${validChallenge}&code_challenge_method=S256&state=abc123&scope=read`
      );
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.targetHost).toBe('vertexaisearch.cloud.google.com');
        expect(res.params.scope).toBe('read');
        expect(res.params.state).toBe('abc123');
      }
    });

    it('blocks Open Redirect attempts', () => {
      const res = parseAndValidateOAuthParams(
        `?response_type=code&client_id=evil&redirect_uri=${encodeURIComponent(
          'https://evil.com/steal'
        )}&code_challenge=${validChallenge}&code_challenge_method=S256`
      );
      expect(res.ok).toBe(false);
    });

    it('blocks downgrade to plain PKCE or implicit flow', () => {
      const plainRes = parseAndValidateOAuthParams(
        `?response_type=code&client_id=gemini&redirect_uri=${encodeURIComponent(
          'https://gemini.google.com/cb'
        )}&code_challenge=${validChallenge}&code_challenge_method=plain`
      );
      expect(plainRes.ok).toBe(false);

      const implicitRes = parseAndValidateOAuthParams(
        `?response_type=token&client_id=gemini&redirect_uri=${encodeURIComponent(
          'https://gemini.google.com/cb'
        )}&code_challenge=${validChallenge}&code_challenge_method=S256`
      );
      expect(implicitRes.ok).toBe(false);
    });
  });
});
