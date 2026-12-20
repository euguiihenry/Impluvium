// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { sanitizeEmailHtml } from '../src/lib/emailSanitize';

describe('sanitizeEmailHtml (IMP-01)', () => {
  it('strips <script>, <form>, <svg onload>, <meta refresh> and on* handlers', () => {
    const payload = `
      <meta http-equiv="refresh" content="0;url=https://evil.example">
      <script>alert(1)</script>
      <img src="x" onerror="alert(2)">
      <form action="https://phish.example"><input name="pw"><button>Login</button></form>
      <svg onload="alert(3)"><circle cx="5" cy="5" r="5"></circle></svg>
      <p style="background:url(http://track.example/p.png);color:red">Olá</p>
      <a href="javascript:alert(4)">Clique</a>
      <a href="https://example.com">Link seguro</a>
    `;

    const res = sanitizeEmailHtml(payload, { allowRemoteImages: false });
    expect(res.html).not.toMatch(/<script/i);
    expect(res.html).not.toMatch(/<meta/i);
    expect(res.html).not.toMatch(/<form/i);
    expect(res.html).not.toMatch(/<svg/i);
    expect(res.html).not.toMatch(/onerror\s*=/i);
    expect(res.html).not.toMatch(/onload\s*=/i);
    expect(res.html).not.toMatch(/javascript:/i);
    expect(res.html).not.toMatch(/url\s*\(\s*http/i);
    expect(res.html).toContain('target="_blank"');
    expect(res.html).toContain('rel="noopener noreferrer"');
    expect(res.srcDoc).toContain("http-equiv=\"Content-Security-Policy\"");
    expect(res.srcDoc).toContain("default-src 'none'");
    expect(res.srcDoc).toContain("img-src data: cid:;");
  });

  it('blocks remote images by default and allows them when explicitly requested', () => {
    const payload = `
      <img src="https://tracker.example/pixel.png" alt="px">
      <img src="cid:inline-1" alt="inline">
      <img src="data:image/png;base64,AAAA" alt="data">
    `;

    const blocked = sanitizeEmailHtml(payload, { allowRemoteImages: false });
    expect(blocked.blockedRemoteImages).toBe(1);
    expect(blocked.html).not.toContain('https://tracker.example/pixel.png');
    expect(blocked.html).toContain('cid:inline-1');
    expect(blocked.html).toContain('data:image/png;base64,AAAA');

    const allowed = sanitizeEmailHtml(payload, { allowRemoteImages: true });
    expect(allowed.blockedRemoteImages).toBe(0);
    expect(allowed.html).toContain('https://tracker.example/pixel.png');
    expect(allowed.html).toContain('referrerpolicy="no-referrer"');
    expect(allowed.srcDoc).toContain("img-src data: cid: https:;");
  });
});
