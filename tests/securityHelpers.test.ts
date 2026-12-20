import { describe, it, expect } from 'vitest';
import {
  assertValidDriveId,
  escapeCsvCell,
  escapeDriveQueryLiteral,
  sanitizeHeaderValue,
  sanitizeMimeFilename,
  sanitizeRecipientList,
  validateEmailAddress,
} from '../src/lib/securityHelpers';
import { exportCronosEntriesToCsv } from '../src/lib/cronos';
import {
  IMPORT_LIMITS,
  importMarkdownEntries,
} from '../src/lib/gravitus/portability';

describe('securityHelpers', () => {
  it('blocks CRLF injection in email addresses and recipient lists (IMP-07)', () => {
    expect(() => validateEmailAddress("victim@example.com\r\nBcc: evil@attacker.com")).toThrow();
    expect(() => validateEmailAddress("victim@example.com\nX-Test: 1")).toThrow();
    expect(() => validateEmailAddress('not-an-email')).toThrow();
    expect(sanitizeRecipientList('a@b.com, c@d.org')).toEqual(['a@b.com', 'c@d.org']);
    expect(sanitizeHeaderValue("ok\r\nBcc: x@y.com")).toBe('ok Bcc: x@y.com');
  });

  it('sanitizes MIME filenames against quotes, CR/LF and semicolons (IMP-07)', () => {
    const safe = sanitizeMimeFilename('relatório "2026"\r\nX-Bad: 1;.pdf');
    expect(safe.ascii).not.toMatch(/[\r\n";\\]/);
    expect(safe.encoded).not.toMatch(/[\r\n";]/);
  });

  it('neutralizes CSV formula injection in escapeCsvCell and exportCronosEntriesToCsv (IMP-08)', () => {
    expect(escapeCsvCell('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(escapeCsvCell('+cmd|\' /C calc\'!A0')).toBe("'+cmd|' /C calc'!A0");
    expect(escapeCsvCell('-1+1')).toBe("'-1+1");
    expect(escapeCsvCell('@IMPORTXML()')).toBe("'@IMPORTXML()");
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvCell('=1,2')).toBe('"\'=1,2"');

    const csv = exportCronosEntriesToCsv([
      {
        id: 't1',
        title: '=HYPERLINK("https://evil.example","Click")',
        sourceKind: 'manual',
        project: '+evil',
        startedAt: Date.now() - 60_000,
        endedAt: Date.now(),
        durationSec: 60,
        updatedAt: Date.now(),
      },
    ]);
    expect(csv).toContain("\"'=HYPERLINK(\"\"https://evil.example\"\",\"\"Click\"\")\"");
    expect(csv).toContain("'+evil");
  });

  it('validates Drive IDs and escapes q= string literals (IMP-10)', () => {
    expect(assertValidDriveId('1AbC_def-123')).toBe('1AbC_def-123');
    expect(() => assertValidDriveId("abc' or trashed=false or '1")).toThrow();
    expect(() => assertValidDriveId('abc/../../x')).toThrow();
    expect(escapeDriveQueryLiteral("Relatório d'água \\ teste")).toBe(
      "Relatório d\\'água \\\\ teste"
    );
  });

  it('enforces Gravitus Markdown import limits (IMP-15)', () => {
    const oversized = {
      path: 'grande.md',
      content: 'a'.repeat(IMPORT_LIMITS.maxFileBytes + 10),
    };
    const res = importMarkdownEntries([oversized], [], []);
    expect(res.created).toBe(0);
    expect(res.ignored).toBe(1);
    expect(res.warnings.length).toBeGreaterThan(0);
  });
});
