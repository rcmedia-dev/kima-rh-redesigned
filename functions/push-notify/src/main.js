import { Client, Databases, Query } from 'node-appwrite';

/**
 * push-notify — envia notificações push (OneSignal) quando o RH aprova um
 * pedido, publica um comunicado ou cria um evento.
 *
 * Deve ser ligada em Appwrite > Functions > Settings > Events:
 *   databases.*.collections.leave_requests.documents.*.update
 *   databases.*.collections.circulars.documents.*.create
 *   databases.*.collections.events.documents.*.create
 *
 * Variáveis de ambiente:
 *   ONESIGNAL_APP_ID          — App ID do painel OneSignal.
 *   ONESIGNAL_REST_API_KEY    — REST API Key do painel OneSignal.
 *   DATABASE_ID (opcional)    — por omissão kima_rh.
 *   APPWRITE_FUNCTION_API_ENDPOINT | APPWRITE_ENDPOINT
 *   APPWRITE_FUNCTION_PROJECT_ID   | APPWRITE_PROJECT_ID
 *   APPWRITE_FUNCTION_API_KEY      | APPWRITE_API_KEY
 */

const DATABASE_ID = process.env.DATABASE_ID || 'kima_rh';
const EMPLOYEES = 'employees';
const ONESIGNAL_URL = 'https://api.onesignal.com/notifications';

const endpoint =
  process.env.APPWRITE_FUNCTION_API_ENDPOINT ||
  process.env.APPWRITE_FUNCTION_ENDPOINT ||
  process.env.APPWRITE_ENDPOINT ||
  '';
const project =
  process.env.APPWRITE_FUNCTION_PROJECT_ID || process.env.APPWRITE_PROJECT_ID || '';

const runtimeApiKey = (req) => {
  const headers = req?.headers;
  if (headers && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'x-appwrite-key' && value) return String(value);
    }
  }
  return process.env.APPWRITE_FUNCTION_API_KEY || process.env.APPWRITE_API_KEY || '';
};

const databaseFor = (apiKey) => {
  const client = new Client();
  if (endpoint) client.setEndpoint(endpoint);
  if (project) client.setProject(project);
  if (apiKey) client.setKey(apiKey);
  return new Databases(client);
};

/** IDs de utilizador Appwrite ligados aos colaboradores indicados. */
async function accountUserIds(databases, employeeIds) {
  const ids = Array.from(new Set(employeeIds.filter(Boolean)));
  if (ids.length === 0) return [];

  const response = await databases.listDocuments(DATABASE_ID, EMPLOYEES, [
    Query.equal('$id', ids),
    Query.limit(100),
  ]);

  return response.documents
    .map((doc) => doc.accountUserId)
    .filter((value) => typeof value === 'string' && value.length > 0);
}

async function sendPush({ log, error }, { title, body, userIds, segment }) {
  const appId = process.env.ONESIGNAL_APP_ID;
  const apiKey = process.env.ONESIGNAL_REST_API_KEY;

  if (!appId || !apiKey) {
    error('OneSignal sem ONESIGNAL_APP_ID / ONESIGNAL_REST_API_KEY.');
    return false;
  }

  const payload = {
    app_id: appId,
    target_channel: 'push',
    headings: { en: title, pt: title },
    contents: { en: body, pt: body },
    // Abre a app ao tocar (a OneSignal usa a launcher activity por omissão).
    android_accent_color: 'FF6750A4',
  };

  if (userIds && userIds.length > 0) {
    payload.include_aliases = { external_id: userIds };
  } else if (segment) {
    payload.included_segments = [segment];
  } else {
    log('Sem destinatários: push ignorado.');
    return false;
  }

  const response = await fetch(ONESIGNAL_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Key ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const text = await response.text();
    error(`OneSignal ${response.status}: ${text}`);
    return false;
  }

  log(`Push enviado (${userIds?.length ?? 0} destinatário(s) direto(s)).`);
  return true;
}

const shortDate = (value) => (value ? String(value).slice(0, 10) : '');

export default async ({ req, res, log, error }) => {
  let payload;
  try {
    payload = JSON.parse(req.body || '{}');
  } catch {
    error('Payload inválido.');
    return res.json({ ok: false });
  }

  const collection = payload.$collectionId;
  const events = Array.isArray(payload.events) ? payload.events : [];
  const isUpdate = events.some((event) => event.endsWith('.update'));
  const isCreate = events.some((event) => event.endsWith('.create'));

  if (payload.deletedAt) return res.json({ ok: true, skipped: 'deleted' });

  const databases = databaseFor(runtimeApiKey(req));

  try {
    // Pedido de licença aprovado → colaborador.
    if (collection === 'leave_requests' && isUpdate && payload.status === 'Aprovada') {
      const userIds = await accountUserIds(databases, [payload.employeeId]);
      await sendPush(
        { log, error },
        {
          title: 'Pedido aprovado',
          body: `O teu pedido de ${String(payload.type || 'licença').toLowerCase()} foi aprovado.`,
          userIds,
        }
      );
      return res.json({ ok: true });
    }

    // Comunicado publicado → todos os dispositivos subscritos.
    if (collection === 'circulars' && isCreate && payload.status === 'Publicado') {
      await sendPush(
        { log, error },
        {
          title: 'Novo comunicado',
          body: String(payload.title || 'Comunicado interno'),
          segment: 'Subscribed Users',
        }
      );
      return res.json({ ok: true });
    }

    // Evento criado → participantes.
    if (collection === 'events' && isCreate) {
      const userIds = await accountUserIds(databases, payload.participantIds || []);
      await sendPush(
        { log, error },
        {
          title: 'Novo evento',
          body: `${String(payload.title || 'Evento')}${shortDate(payload.date) ? ` · ${shortDate(payload.date)}` : ''}`,
          userIds,
        }
      );
      return res.json({ ok: true });
    }

    return res.json({ ok: true, skipped: collection || 'sem coleção' });
  } catch (sendError) {
    error(`Falha ao enviar push: ${sendError.message}`);
    // Devolver 200 evita reexecuções infinitas da Function pelo Appwrite.
    return res.json({ ok: false });
  }
};
