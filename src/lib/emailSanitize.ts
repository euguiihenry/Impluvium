import DOMPurify from 'dompurify';

export interface SanitizeEmailResult {
  html: string;
  srcDoc: string;
  blockedRemoteImages: number;
}

const FORBID_TAGS = [
  'script',
  'style',
  'form',
  'input',
  'textarea',
  'select',
  'button',
  'iframe',
  'frame',
  'frameset',
  'object',
  'embed',
  'applet',
  'link',
  'meta',
  'base',
  'svg',
  'math',
  'noscript',
  'template',
];

const FORBID_ATTR = [
  'srcset',
  'background',
  'formaction',
  'xlink:href',
  'poster',
  'action',
  'dynsrc',
  'lowsrc',
];

const ALLOWED_LINK_PROTOCOLS = /^(?:https?:|mailto:|tel:)/i;
const INLINE_IMG_PROTOCOLS = /^(?:cid:|data:image\/(?:png|jpe?g|gif|webp|bmp);base64,)/i;
const REMOTE_URL_CSS_RE = /url\s*\(\s*(['"]?)\s*(?!data:image\/)[^)]*\1\s*\)/gi;

/**
 * Strips remote url(...) references from inline style attributes when images are blocked.
 */
function sanitizeInlineStyle(styleValue: string, allowRemoteImages: boolean): string {
  const cleaned = styleValue
    .replace(/expression\s*\(/gi, '')
    .replace(/@import\b[^;]*/gi, '')
    .replace(/behavior\s*:/gi, '');
  if (allowRemoteImages) return cleaned;
  return cleaned.replace(REMOTE_URL_CSS_RE, 'none');
}

/**
 * Builds the CSP meta tag placed inside the sandboxed email iframe srcDoc.
 */
export function buildEmailIframeCsp(allowRemoteImages: boolean): string {
  const imgSrc = allowRemoteImages ? 'data: cid: https:' : 'data: cid:';
  return `default-src 'none'; img-src ${imgSrc}; style-src 'unsafe-inline'; font-src 'none'; script-src 'none'; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none';`;
}

/**
 * Sanitizes untrusted email HTML using DOMPurify with a strict allowlist.
 * - Blocks scripts, forms, iframes, objects, SVGs, meta refresh, style tags.
 * - Removes inline event handlers (on*) and javascript:/data: links.
 * - Forces rel="noopener noreferrer" and target="_blank" on all <a> elements.
 * - Blocks remote images and CSS url() by default (inline cid:/data: allowed).
 */
export function sanitizeEmailHtml(
  rawHtml: string,
  options: { allowRemoteImages?: boolean } = {}
): SanitizeEmailResult {
  const allowRemoteImages = options.allowRemoteImages === true;
  let blockedRemoteImages = 0;

  if (!rawHtml || !rawHtml.trim()) {
    const csp = buildEmailIframeCsp(allowRemoteImages);
    return {
      html: '',
      srcDoc: `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"></head><body></body></html>`,
      blockedRemoteImages: 0,
    };
  }

  const purifier = DOMPurify(window);

  purifier.addHook('afterSanitizeAttributes', (node) => {
    const tag = node.tagName ? node.tagName.toUpperCase() : '';

    // Enforce safe links
    if (tag === 'A') {
      const href = (node.getAttribute('href') || '').trim();
      if (!href || !ALLOWED_LINK_PROTOCOLS.test(href)) {
        node.removeAttribute('href');
      }
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }

    // Block remote images by default; allow cid: and safe inline data:image/*
    if (tag === 'IMG') {
      let src = (node.getAttribute('src') || '').trim();
      if (allowRemoteImages && src.startsWith('//')) {
        src = `https:${src}`;
        node.setAttribute('src', src);
      }
      const isInline = INLINE_IMG_PROTOCOLS.test(src);
      const isHttps = /^https:\/\//i.test(src);

      if (isInline) {
        // Keep safe inline image
      } else if (allowRemoteImages && isHttps) {
        node.setAttribute('referrerpolicy', 'no-referrer');
      } else {
        if (src) blockedRemoteImages += 1;
        node.removeAttribute('src');
        node.setAttribute('data-blocked-remote-img', '1');
        if (!node.getAttribute('alt')) {
          node.setAttribute('alt', 'Imagem remota bloqueada');
        }
      }
    }

    // Strip url() / expression() from inline style attributes
    if (node.hasAttribute('style')) {
      const nextStyle = sanitizeInlineStyle(
        node.getAttribute('style') || '',
        allowRemoteImages
      );
      if (nextStyle.trim()) {
        node.setAttribute('style', nextStyle);
      } else {
        node.removeAttribute('style');
      }
    }
  });

  const cleanHtml = purifier.sanitize(rawHtml, {
    FORBID_TAGS,
    FORBID_ATTR,
    ADD_ATTR: ['target', 'rel', 'referrerpolicy', 'data-blocked-remote-img'],
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
    KEEP_CONTENT: true,
  });

  purifier.removeAllHooks();

  const csp = buildEmailIframeCsp(allowRemoteImages);
  const srcDoc = [
    '<!doctype html>',
    '<html lang="pt-BR">',
    '<head>',
    '<meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    '<style>html,body{margin:0;padding:12px;font-family:system-ui,-apple-system,sans-serif;font-size:14px;line-height:1.5;color:#1a1506;word-wrap:break-word;}img{max-width:100%;height:auto;}img[data-blocked-remote-img="1"]{display:inline-block;padding:2px 6px;border:1px dashed #a8a29e;border-radius:4px;font-size:12px;color:#57534e;}</style>',
    '</head>',
    `<body>${cleanHtml}</body>`,
    '</html>',
  ].join('');

  return {
    html: cleanHtml,
    srcDoc,
    blockedRemoteImages,
  };
}
