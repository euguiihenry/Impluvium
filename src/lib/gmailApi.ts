import {
  fetchGoogleWithAuth,
  GoogleInsufficientScopeError,
  type GoogleAccountConnection,
} from './googleCalendar';
import { sanitizeHeaderValue, sanitizeRecipientList } from './securityHelpers';

const GMAIL_API_BASE = 'https://gmail.googleapis.com/gmail/v1/users/me';

export type MailFolderId = 'INBOX' | 'SENT' | 'DRAFT' | 'SPAM' | 'ARCHIVE' | 'TRASH';

export interface GmailMessageSummary {
  id: string;
  threadId: string;
  from: string;
  fromName: string;
  to: string;
  subject: string;
  snippet: string;
  date: string;
  timestamp: number;
  isUnread: boolean;
  labelIds: string[];
}

export interface GmailMessageDetail extends GmailMessageSummary {
  bodyHtml: string | null;
  bodyText: string;
}

interface GmailHeader {
  name: string;
  value: string;
}

interface GmailPayloadPart {
  mimeType?: string;
  body?: { data?: string; attachmentId?: string };
  parts?: GmailPayloadPart[];
  headers?: GmailHeader[];
}

interface InlineImagePart {
  contentId: string;
  mimeType: string;
  data?: string;
  attachmentId?: string;
}

function collectInlineImages(part?: GmailPayloadPart, acc: InlineImagePart[] = []): InlineImagePart[] {
  if (!part) return acc;
  if (part.mimeType && part.mimeType.toLowerCase().startsWith('image/')) {
    const rawCid = getHeader(part.headers, 'Content-ID') || getHeader(part.headers, 'Content-Id');
    const cid = rawCid.replace(/^<|>$/g, '').trim();
    if (cid && (part.body?.data || part.body?.attachmentId)) {
      acc.push({
        contentId: cid,
        mimeType: part.mimeType.toLowerCase(),
        data: part.body?.data,
        attachmentId: part.body?.attachmentId,
      });
    }
  }
  if (part.parts) {
    for (const sub of part.parts) {
      collectInlineImages(sub, acc);
    }
  }
  return acc;
}

function toStandardBase64(base64Url: string): string {
  const normalized = base64Url.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  return pad ? normalized + '='.repeat(4 - pad) : normalized;
}

function decodeBase64Url(data?: string): string {
  if (!data) return '';
  try {
    const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
  } catch {
    return '';
  }
}

function getHeader(headers: GmailHeader[] | undefined, name: string): string {
  if (!headers) return '';
  const target = name.toLowerCase();
  return headers.find((h) => h.name.toLowerCase() === target)?.value || '';
}

function parseFromName(fromHeader: string): string {
  const match = fromHeader.match(/^"?([^"<]+)"?\s*</);
  if (match && match[1].trim()) return match[1].trim();
  const emailOnly = fromHeader.replace(/[<>]/g, '').trim();
  return emailOnly.split('@')[0] || emailOnly || 'Desconhecido';
}

function extractBody(part?: GmailPayloadPart): { html: string | null; text: string } {
  if (!part) return { html: null, text: '' };

  if (part.mimeType === 'text/html' && part.body?.data) {
    return { html: decodeBase64Url(part.body.data), text: '' };
  }
  if (part.mimeType === 'text/plain' && part.body?.data) {
    return { html: null, text: decodeBase64Url(part.body.data) };
  }

  let html: string | null = null;
  let text = '';
  if (part.parts) {
    for (const sub of part.parts) {
      const res = extractBody(sub);
      if (res.html && !html) html = res.html;
      if (res.text && !text) text = res.text;
    }
  }
  return { html, text };
}

export class GmailScopeError extends Error {
  constructor(message = 'Permissão do Gmail necessária para esta conta.') {
    super(message);
    this.name = 'GmailScopeError';
  }
}

async function gmailFetch<T>(
  account: GoogleAccountConnection,
  path: string,
  init?: RequestInit,
): Promise<T> {
  let res: Response;
  try {
    res = await fetchGoogleWithAuth(account, `${GMAIL_API_BASE}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers || {}),
      },
    });
  } catch (err) {
    if (err instanceof GoogleInsufficientScopeError) {
      throw new GmailScopeError('Esta conta precisa autorizar o acesso ao Gmail.');
    }
    throw err;
  }

  if (res.status === 401) {
    throw new Error('Sessão expirada. Reconecte a conta.');
  }

  if (res.status === 403) {
    const text = await res.text();
    if (
      text.includes('ACCESS_TOKEN_SCOPE_INSUFFICIENT') ||
      text.includes('insufficient') ||
      text.includes('Insufficient Permission')
    ) {
      throw new GmailScopeError('Esta conta precisa autorizar o acesso ao Gmail.');
    }
    throw new Error(text || 'Acesso negado pela Gmail API.');
  }

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `Erro Gmail API (${res.status})`);
  }

  if (res.status === 204) return {} as T;
  return res.json() as Promise<T>;
}

export interface GmailMessageListResult {
  messages: GmailMessageSummary[];
  nextPageToken?: string;
}

export async function listGmailMessages(
  account: GoogleAccountConnection,
  options: { folder: MailFolderId; query?: string; maxResults?: number; pageToken?: string },
): Promise<GmailMessageListResult> {
  const params = new URLSearchParams();
  params.set('maxResults', String(options.maxResults ?? 20));
  if (options.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  if (options.folder === 'ARCHIVE') {
    const baseQ = '-in:inbox -in:trash -in:spam -in:draft';
    params.set('q', options.query ? `${baseQ} ${options.query}` : baseQ);
  } else {
    params.set('labelIds', options.folder);
    if (options.query) params.set('q', options.query);
  }

  const listData = await gmailFetch<{
    messages?: { id: string; threadId: string }[];
    nextPageToken?: string;
  }>(
    account,
    `/messages?${params.toString()}`,
  );

  const refs = listData.messages || [];
  if (refs.length === 0) return { messages: [], nextPageToken: undefined };

  // Fetch metadata in batches of 10 for fast initial load without hitting 429
  const details: {
    id: string;
    threadId: string;
    labelIds?: string[];
    snippet?: string;
    internalDate?: string;
    payload?: GmailPayloadPart;
  }[] = [];

  for (let i = 0; i < refs.length; i += 10) {
    const chunk = refs.slice(i, i + 10);
    const chunkResults = await Promise.all(
      chunk.map((ref) =>
        gmailFetch<{
          id: string;
          threadId: string;
          labelIds?: string[];
          snippet?: string;
          internalDate?: string;
          payload?: GmailPayloadPart;
        }>(
          account,
          `/messages/${ref.id}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
        ),
      ),
    );
    details.push(...chunkResults);
  }

  const messages = details.map((msg) => {
    const headers = msg.payload?.headers;
    const from = getHeader(headers, 'From');
    const to = getHeader(headers, 'To');
    const subject = getHeader(headers, 'Subject') || '(Sem assunto)';
    const date = getHeader(headers, 'Date');
    const labelIds = msg.labelIds || [];
    return {
      id: msg.id,
      threadId: msg.threadId,
      from,
      fromName: parseFromName(from),
      to,
      subject,
      snippet: msg.snippet || '',
      date,
      timestamp: Number(msg.internalDate || 0),
      isUnread: labelIds.includes('UNREAD'),
      labelIds,
    };
  });

  return { messages, nextPageToken: listData.nextPageToken };
}

export async function getGmailMessageDetail(
  account: GoogleAccountConnection,
  messageId: string,
): Promise<GmailMessageDetail> {
  const msg = await gmailFetch<{
    id: string;
    threadId: string;
    labelIds?: string[];
    snippet?: string;
    internalDate?: string;
    payload?: GmailPayloadPart;
  }>(account, `/messages/${messageId}?format=full`);

  const headers = msg.payload?.headers;
  const from = getHeader(headers, 'From');
  const to = getHeader(headers, 'To');
  const subject = getHeader(headers, 'Subject') || '(Sem assunto)';
  const date = getHeader(headers, 'Date');
  const labelIds = msg.labelIds || [];
  const { html: rawHtml, text } = extractBody(msg.payload);
  let html = rawHtml;

  // Resolve inline cid: images so they render inside sandboxed <iframe srcDoc>
  if (html && html.includes('cid:')) {
    const inlineParts = collectInlineImages(msg.payload);
    if (inlineParts.length > 0) {
      const resolvedEntries = await Promise.all(
        inlineParts.map(async (part) => {
          try {
            let b64Url = part.data;
            if (!b64Url && part.attachmentId) {
              const att = await gmailFetch<{ data?: string }>(
                account,
                `/messages/${messageId}/attachments/${part.attachmentId}`,
              );
              b64Url = att.data;
            }
            if (!b64Url) return null;
            return {
              cid: part.contentId,
              dataUri: `data:${part.mimeType};base64,${toStandardBase64(b64Url)}`,
            };
          } catch {
            return null;
          }
        }),
      );
      for (const entry of resolvedEntries) {
        if (!entry) continue;
        const escapedCid = entry.cid.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        html = html.replace(new RegExp(`cid:${escapedCid}`, 'gi'), entry.dataUri);
      }
    }
  }

  return {
    id: msg.id,
    threadId: msg.threadId,
    from,
    fromName: parseFromName(from),
    to,
    subject,
    snippet: msg.snippet || '',
    date,
    timestamp: Number(msg.internalDate || 0),
    isUnread: labelIds.includes('UNREAD'),
    labelIds,
    bodyHtml: html,
    bodyText: text || msg.snippet || '',
  };
}

export async function modifyGmailMessageLabels(
  account: GoogleAccountConnection,
  messageId: string,
  body: { addLabelIds?: string[]; removeLabelIds?: string[] },
): Promise<void> {
  await gmailFetch(account, `/messages/${messageId}/modify`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function sendGmailMessage(
  account: GoogleAccountConnection,
  params: { to: string; subject: string; body: string },
): Promise<void> {
  const safeTo = sanitizeRecipientList(params.to).join(', ');
  const safeSubject = sanitizeHeaderValue(params.subject);
  const rawLines = [
    `To: ${safeTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(safeSubject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    '',
    params.body,
  ];
  const raw = btoa(unescape(encodeURIComponent(rawLines.join('\r\n'))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  await gmailFetch(account, '/messages/send', {
    method: 'POST',
    body: JSON.stringify({ raw }),
  });
}

const avatarCache = new Map<string, string | null>();

export function extractEmailAddress(header: string): string {
  const match = header.match(/<([^>]+)>/);
  return (match ? match[1] : header).trim().toLowerCase();
}

export async function fetchContactAvatars(
  account: GoogleAccountConnection,
  emails: string[],
): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const toFetch: string[] = [];

  for (const raw of emails) {
    const email = extractEmailAddress(raw);
    if (!email || !email.includes('@')) continue;
    if (avatarCache.has(email)) {
      const cached = avatarCache.get(email);
      if (cached) result[email] = cached;
    } else if (!toFetch.includes(email)) {
      toFetch.push(email);
    }
  }

  // Search up to 15 unique emails per batch via People API
  await Promise.all(
    toFetch.slice(0, 15).map(async (email) => {
      try {
        const res = await fetchGoogleWithAuth(
          account,
          `https://people.googleapis.com/v1/people:searchContacts?query=${encodeURIComponent(
            email,
          )}&readMask=photos,emailAddresses`,
        );
        if (res.ok) {
          const data = (await res.json()) as {
            results?: { person?: { photos?: { url?: string }[] } }[];
          };
          const photo = data.results?.[0]?.person?.photos?.[0]?.url || null;
          if (photo) {
            avatarCache.set(email, photo);
            result[email] = photo;
            return;
          }
        }

        const otherRes = await fetchGoogleWithAuth(
          account,
          `https://people.googleapis.com/v1/otherContacts:search?query=${encodeURIComponent(
            email,
          )}&readMask=photos,emailAddresses`,
        );
        if (otherRes.ok) {
          const otherData = (await otherRes.json()) as {
            results?: { person?: { photos?: { url?: string }[] } }[];
          };
          const otherPhoto = otherData.results?.[0]?.person?.photos?.[0]?.url || null;
          avatarCache.set(email, otherPhoto);
          if (otherPhoto) result[email] = otherPhoto;
          return;
        }
        avatarCache.set(email, null);
      } catch {
        avatarCache.set(email, null);
      }
    }),
  );

  return result;
}
