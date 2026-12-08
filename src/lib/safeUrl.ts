/**
 * Validates that an external URL uses an explicit http: or https: protocol,
 * preventing javascript:, data:, or vbscript: XSS vectors in anchor tags.
 */
export function safeExternalUrl(raw?: string | null): string | undefined {
  const trimmed = (raw || '').trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.href;
    }
    return undefined;
  } catch {
    return undefined;
  }
}
