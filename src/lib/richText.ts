import DOMPurify from 'dompurify';

const ALLOWED_TAGS = [
  'p',
  'br',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'blockquote',
  'span',
  'div',
];

const ALLOWED_STYLE_PROPS = new Set([
  'font-family',
  'font-size',
  'text-align',
  'line-height',
]);

const isSafeFontFamily = (value: string) => {
  const normalized = value
    .replace(/["']/g, '')
    .split(',')
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
  return (
    normalized.length > 0 &&
    normalized.every((part) =>
      ['arial', 'times new roman', 'serif', 'sans-serif', 'inherit'].includes(part)
    )
  );
};

const isSafeFontSize = (value: string) => {
  const match = value.trim().match(/^(\d{1,2}(?:\.\d+)?)px$/i);
  if (!match) return false;
  const size = Number(match[1]);
  return size >= 8 && size <= 48;
};

const isSafeTextAlign = (value: string) =>
  ['left', 'center', 'right', 'justify'].includes(value.trim().toLowerCase());

const isSafeLineHeight = (value: string) => {
  const match = value.trim().match(/^(\d(?:\.\d+)?)$/);
  if (!match) return false;
  const height = Number(match[1]);
  return height >= 1 && height <= 3;
};

const filterStyle = (style: string) => {
  const safe: string[] = [];

  for (const declaration of style.split(';')) {
    const [rawProp, ...rest] = declaration.split(':');
    const prop = rawProp?.trim().toLowerCase();
    const value = rest.join(':').trim();
    if (!prop || !value || !ALLOWED_STYLE_PROPS.has(prop)) continue;

    if (prop === 'font-family' && isSafeFontFamily(value)) {
      safe.push(`font-family: ${value}`);
    } else if (prop === 'font-size' && isSafeFontSize(value)) {
      safe.push(`font-size: ${value}`);
    } else if (prop === 'text-align' && isSafeTextAlign(value)) {
      safe.push(`text-align: ${value.toLowerCase()}`);
    } else if (prop === 'line-height' && isSafeLineHeight(value)) {
      safe.push(`line-height: ${value}`);
    }
  }

  return safe.join('; ');
};

/**
 * Sanitiza o HTML do editor de comunicados. Só são permitidas as marcas e as
 * propriedades CSS usadas pelo editor, evitando scripts/estilos arbitrários.
 */
export function sanitizeCircularHtml(html: string): string {
  const clean = DOMPurify.sanitize(html || '<p></p>', {
    ALLOWED_TAGS,
    ALLOWED_ATTR: ['style'],
    ALLOW_DATA_ATTR: false,
  });

  if (typeof document === 'undefined') return clean;

  const template = document.createElement('template');
  template.innerHTML = clean;
  template.content.querySelectorAll<HTMLElement>('[style]').forEach((element) => {
    const safe = filterStyle(element.getAttribute('style') ?? '');
    if (safe) element.setAttribute('style', safe);
    else element.removeAttribute('style');
  });

  return template.innerHTML;
}

/** Texto simples do comunicado, para listas, resumos e pesquisa. */
export function plainTextFromHtml(html: string, maxLength = 20000): string {
  if (typeof document === 'undefined') {
    return html
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, maxLength);
  }

  const container = document.createElement('div');
  container.innerHTML = html;
  return (container.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength);
}

export function circularHtmlIsEmpty(html: string): boolean {
  return plainTextFromHtml(html).length === 0;
}
