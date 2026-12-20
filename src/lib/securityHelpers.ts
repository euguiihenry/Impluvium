const STRICT_EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/;
const DRIVE_ID_RE = /^[A-Za-z0-9_-]+$/;
const CSV_FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Strips CR, LF and ASCII control chars from a header value to prevent CRLF / MIME injection.
 */
export function sanitizeHeaderValue(value: string): string {
  return String(value ?? '').replace(/[\r\n\0-\x1F\x7F]+/g, ' ').trim();
}

/**
 * Validates and returns a clean email address, or throws if invalid / contains CRLF.
 */
export function validateEmailAddress(raw: string): string {
  const cleaned = String(raw ?? '').trim();
  if (/[\r\n\0-\x1F\x7F]/.test(cleaned) || !STRICT_EMAIL_RE.test(cleaned)) {
    throw new Error('Endereço de e-mail inválido.');
  }
  return cleaned;
}

/**
 * Parses and validates one or more email addresses separated by commas or semicolons.
 */
export function sanitizeRecipientList(input: string | string[]): string[] {
  const items = Array.isArray(input)
    ? input
    : String(input ?? '')
        .split(/[,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
  if (items.length === 0) {
    throw new Error('Informe ao menos um destinatário válido.');
  }
  return items.map((addr) => validateEmailAddress(addr));
}

/**
 * Produces a safe ASCII filename (allowlist) plus RFC 5987 UTF-8 encoded filename for MIME headers.
 */
export function sanitizeMimeFilename(raw: string, fallback = 'arquivo.pdf'): {
  ascii: string;
  encoded: string;
} {
  const stripped = sanitizeHeaderValue(raw).replace(/["\\/;]/g, '').trim();
  const base = stripped || fallback;
  const ascii = base.replace(/[^A-Za-z0-9._ -]/g, '_').replace(/\s+/g, ' ').trim() || fallback;
  const encoded = encodeURIComponent(base).replace(/['()*]/g, (c) =>
    `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return { ascii, encoded };
}

/**
 * Escapes backslashes and single quotes for Google Drive API `q=` string literals.
 */
export function escapeDriveQueryLiteral(value: string): string {
  return String(value ?? '').replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

/**
 * Validates a Google Drive file/folder ID strictly before interpolating it into `q=`.
 */
export function assertValidDriveId(id: string): string {
  const cleaned = String(id ?? '').trim();
  if (!DRIVE_ID_RE.test(cleaned)) {
    throw new Error('Identificador de pasta/arquivo do Drive inválido.');
  }
  return cleaned;
}

/**
 * Builds an encoded Google Drive `q=` query parameter safely escaping literals.
 */
export function driveQ(template: string): string {
  return encodeURIComponent(template);
}

/**
 * Neutralizes CSV/Spreadsheet formula injection (CWE-1236) before standard CSV quoting.
 */
export function escapeCsvCell(val: string | number | undefined): string {
  const raw = String(val ?? '');
  const safe = CSV_FORMULA_PREFIX_RE.test(raw) ? `'${raw}` : raw;
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}
