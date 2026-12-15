// Consulta de NIF no Portal do Contribuinte (AGT) — versão web.
//
// O navegador não pode fazer esta consulta direto ao site da AGT porque
// o portal usa cookies de sessão e não aceita chamadas de outros sites.
// Por isso a versão web chama esta função primeiro, e esta função
// faz a mesma consulta que a app desktop faz no lado Rust.

import { request as httpsRequest } from 'node:https';

const AGT_URL =
  'https://portaldocontribuinte.minfin.gov.ao/consultar-headNifId-do-contribuinte';

const AGT_HOST = 'portaldocontribuinte.minfin.gov.ao';
const AGT_PATH = '/consultar-headNifId-do-contribuinte';

const AGT_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';

export const runtime = 'nodejs';
export const maxDuration = 60;

interface AgtCompany {
  nif: string;
  name: string;
  tipo: string;
  estado: string;
  inadimplente: string;
  regimeIva: string;
  residenteFiscal: boolean;
  residenteLabel: string;
}

const decodeEntities = (input: string) =>
  input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&');

const stripHtml = (input: string) =>
  decodeEntities(
    input
      .replace(/<!--[\s\S]*?-->/g, '')
      .replace(/<[^>]+>/g, '')
      .trim()
  ).trim();

function parseAgtPanel(panel: string): AgtCompany {
  const labelRe = /<label([^>]*)>([\s\S]*?)<\/label>/gi;
  const fields = new Map<string, string>();
  let residenteLabel = '';
  let pending: string | null = null;

  for (const match of panel.matchAll(labelRe)) {
    const attrs = match[1] ?? '';
    const text = stripHtml(match[2] ?? '');

    if (/bold/i.test(attrs)) {
      pending = text.replace(/:\s*$/, '').trim();
    } else if (pending !== null) {
      const field = pending;
      pending = null;
      if (!text) {
        pending = field;
        continue;
      }
      if (!field) {
        residenteLabel = text;
      } else {
        fields.set(field.toLowerCase(), text);
      }
    }
  }

  const get = (needle: string) => {
    for (const [key, value] of fields) {
      if (key.includes(needle)) return value;
    }
    return '';
  };

  const name = get('nome');
  if (!name) {
    throw new Error('NIF não encontrado na base de dados da AGT. Verifique o número introduzido.');
  }

  const lower = residenteLabel.toLowerCase();
  const residenteFiscal =
    lower.includes('residente fiscal') ||
    (lower.includes('residente') &&
      !lower.includes('não residente') &&
      !lower.includes('nao residente'));

  return {
    nif: get('nif'),
    name,
    tipo: get('tipo'),
    estado: get('estado'),
    inadimplente: get('inadimplente'),
    regimeIva: get('regime'),
    residenteFiscal,
    residenteLabel,
  };
}

interface HttpResult {
  status: number;
  body: string;
  setCookie: string[];
}

function agtRequest(
  method: 'GET' | 'POST',
  body: string | undefined,
  cookies: Map<string, string>,
  extraHeaders: Record<string, string> = {}
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = {
      'User-Agent': AGT_USER_AGENT,
      'Accept-Language': 'pt-PT,pt;q=0.9,en;q=0.8',
      ...extraHeaders,
    };
    if (cookies.size) {
      headers.Cookie = [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
    }
    if (body !== undefined) {
      headers['Content-Length'] = String(Buffer.byteLength(body));
    }

    // O portal da AGT não envia a cadeia de certificados completa.
    // Sem isto, a ligação falha em quase todos os servidores.
    const req = httpsRequest(
      {
        host: AGT_HOST,
        path: AGT_PATH,
        method,
        headers,
        rejectUnauthorized: false,
        timeout: 30_000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = res.headers['set-cookie'];
          const setCookie = Array.isArray(raw) ? raw : raw ? [raw] : [];
          resolve({
            status: res.statusCode ?? 0,
            body: Buffer.concat(chunks).toString('utf8'),
            setCookie,
          });
        });
      }
    );

    req.on('timeout', () => req.destroy(new Error('Tempo de espera esgotado na consulta à AGT.')));
    req.on('error', reject);
    if (body !== undefined) req.write(body);
    req.end();
  });
}

function saveCookies(jar: Map<string, string>, setCookie: string[]) {
  for (const raw of setCookie) {
    const pair = raw.split(';')[0]?.trim();
    const eq = pair?.indexOf('=');
    if (pair && eq !== undefined && eq > 0) {
      jar.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
  }
}

async function fetchAgtCompany(nif: string): Promise<AgtCompany> {
  const jar = new Map<string, string>();

  const pageResult = await agtRequest('GET', undefined, jar, {
    Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  }).catch((error: unknown) => {
    throw new Error(
      `Não foi possível abrir o Portal do Contribuinte: ${
        error instanceof Error ? error.message : 'erro de ligação'
      }`
    );
  });
  saveCookies(jar, pageResult.setCookie);

  if (pageResult.status < 200 || pageResult.status >= 300) {
    throw new Error(
      pageResult.status === 404
        ? 'A página de consulta da AGT não foi encontrada.'
        : `O Portal do Contribuinte respondeu com o estado ${pageResult.status}.`
    );
  }

  const page = pageResult.body;

  const nifField = page.match(/name="([^"]*:txtNIFNumber)"/)?.[1];
  if (!nifField) {
    throw new Error('Não foi possível localizar o formulário de consulta da AGT.');
  }

  const formId = nifField.split(':')[0] || 'j_id_2x';
  const formStart = page.indexOf(`<form id="${formId}"`);
  if (formStart < 0) {
    throw new Error('Não foi possível localizar o formulário de consulta da AGT.');
  }
  const formEndRel = page.slice(formStart).indexOf('</form>');
  if (formEndRel < 0) throw new Error('Formulário de consulta da AGT incompleto.');
  const formBlock = page.slice(formStart, formStart + formEndRel);

  const viewState = formBlock.match(
    /name="javax\.faces\.ViewState"[^>]*value="([^"]*)"/
  )?.[1];
  if (!viewState) throw new Error('Sessão da AGT inválida. Tente novamente.');

  const source =
    formBlock.match(/<button[^>]*name="([^"]+)"[^>]*>/)?.[1] ?? `${formId}:j_id_34`;
  const render =
    formBlock.match(/u:&quot;([^&]+)&quot;/)?.[1] ?? 'showpanelNIF';

  const params = new URLSearchParams({
    'javax.faces.partial.ajax': 'true',
    'javax.faces.source': source,
    'javax.faces.partial.execute': formId,
    'javax.faces.partial.render': render,
    [source]: source,
    [nifField]: nif,
    [`${formId}_SUBMIT`]: '1',
    'javax.faces.ViewState': decodeEntities(viewState),
  });

  const result = await agtRequest('POST', params.toString(), jar, {
    Accept: 'application/xml, text/xml, */*; q=0.01',
    'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
    'Faces-Request': 'partial/ajax',
    'X-Requested-With': 'XMLHttpRequest',
    Origin: 'https://portaldocontribuinte.minfin.gov.ao',
    Referer: AGT_URL,
  }).catch((error: unknown) => {
    throw new Error(
      `Não foi possível consultar a AGT: ${
        error instanceof Error ? error.message : 'erro de ligação'
      }`
    );
  });
  saveCookies(jar, result.setCookie);

  if (result.status < 200 || result.status >= 300) {
    throw new Error(`O Portal do Contribuinte respondeu com o estado ${result.status}.`);
  }

  const escapedRender = render.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const panel = result.body.match(
    new RegExp(`<update id="${escapedRender}"><!\\[CDATA\\[([\\s\\S]*?)\\]\\]></update>`, 'i')
  )?.[1];
  if (!panel) {
    throw new Error('Não foi possível obter os dados da empresa junto da AGT. Verifique o NIF.');
  }

  return parseAgtPanel(panel);
}

const json = (res: NodeResponse, status: number, body: unknown) => {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(payload),
  });
  res.end(payload);
};

async function handleRequest(request: NodeRequest): Promise<{ status: number; body: unknown }> {
  let nif = '';

  const method = (request.method ?? 'GET').toUpperCase();
  if (method === 'GET') {
    const url = new URL(request.url ?? '/', 'http://localhost');
    nif = url.searchParams.get('nif') ?? '';
  } else if (method === 'POST') {
    const rawBody = await readRequestBody(request).catch(() => null);
    if (rawBody === null) {
      return { status: 400, body: { error: 'Pedido inválido.' } };
    }
    try {
      const parsed = rawBody ? (JSON.parse(rawBody) as { nif?: unknown }) : {};
      nif = typeof parsed?.nif === 'string' ? parsed.nif : '';
    } catch {
      return { status: 400, body: { error: 'Pedido inválido.' } };
    }
  } else {
    return { status: 405, body: { error: 'Método não permitido.' } };
  }

  const digits = nif.trim();
  if (!digits) return { status: 400, body: { error: 'Indique o NIF a consultar.' } };
  if (!/^\d{10}$/.test(digits)) {
    return { status: 400, body: { error: 'O NIF da empresa deve ter 10 dígitos.' } };
  }
  if (!digits.startsWith('5')) {
    return { status: 400, body: { error: 'O NIF de empresa deve começar por 5.' } };
  }

  try {
    const company = await fetchAgtCompany(digits);
    return { status: 200, body: company };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : 'Não foi possível consultar o NIF junto da AGT.';
    const notFound = /não encontrado/i.test(message);
    return { status: notFound ? 404 : 502, body: { error: message } };
  }
}

function readRequestBody(request: NodeRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk as never)));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}

type NodeRequest = import('node:http').IncomingMessage;
type NodeResponse = import('node:http').ServerResponse;

export default async function handler(request: NodeRequest, response: NodeResponse): Promise<void> {
  try {
    const result = await handleRequest(request);
    json(response, result.status, result.body);
  } catch {
    if (!response.headersSent) {
      json(response, 502, {
        error: 'Não foi possível consultar o NIF junto da AGT. Tente novamente.',
      });
    }
  }
}
