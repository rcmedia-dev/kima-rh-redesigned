import { AppwriteException, Client, Databases, Query, Teams, Users } from 'node-appwrite';

/**
 * provisionCompany — cria (ou recupera) a empresa do utilizador autenticado.
 *
 * Passos idempotentes:
 *   1. identificação do utilizador pelo header `x-appwrite-user-id`;
 *   2. equipa `emp-<userId>` (tenant da empresa);
 *   3. membership `owner` do utilizador;
 *   4. documento `tenant-<teamId>` na coleção `tenants`;
 *   5. `prefs.tenantId` na conta.
 *
 * Devolve `{ ok: true, tenantId }`. Pode ser chamada em cada login: repetir não
 * duplica nada.
 *
 * Variáveis de ambiente (a API key é injetada pelo runtime da Function):
 *   APPWRITE_FUNCTION_API_ENDPOINT | APPWRITE_ENDPOINT
 *   APPWRITE_FUNCTION_PROJECT_ID   | APPWRITE_PROJECT_ID
 *   APPWRITE_FUNCTION_API_KEY      | APPWRITE_API_KEY
 *   DATABASE_ID (opcional, por omissão kima_rh)
 *   TENANT_SLUG_PREFIX (opcional, por omissão emp-)
 */

const DATABASE_ID = process.env.DATABASE_ID || 'kima_rh';
const TENANTS = 'tenants';
const TEAM_PREFIX = process.env.TENANT_SLUG_PREFIX || 'emp-';
const MEMBERSHIP_ROLES = ['owner'];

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

const headerValue = (req, name) => {
  const headers = req?.headers;
  if (!headers || typeof headers !== 'object') return '';
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === name) return value ? String(value) : '';
  }
  return '';
};

const servicesFor = (apiKey) => {
  const client = new Client();
  if (endpoint) client.setEndpoint(endpoint);
  if (project) client.setProject(project);
  if (apiKey) client.setKey(apiKey);
  return {
    databases: new Databases(client),
    teams: new Teams(client),
    users: new Users(client),
  };
};

const nowIso = () => new Date().toISOString();

const readBody = (req) => {
  if (req.bodyJson && typeof req.bodyJson === 'object') return req.bodyJson;
  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  return req.body && typeof req.body === 'object' ? req.body : {};
};

const jsonError = (res, status, code, message) =>
  res.json({ ok: false, code, error: message }, status);

const isNotFound = (error) =>
  error instanceof AppwriteException && (error.code === 404 || error.type === 'team_not_found');

const tenantIdFor = (userId) => `${TEAM_PREFIX}${userId}`.slice(0, 36);

export default async ({ req, res, log, error }) => {
  const apiKey = runtimeApiKey(req);
  if (!endpoint || !project || !apiKey) {
    error('Configuração Appwrite em falta na Function.');
    return jsonError(res, 500, 'configuration', 'Serviço temporariamente indisponível.');
  }

  const userId = headerValue(req, 'x-appwrite-user-id');
  if (!userId) {
    return jsonError(res, 401, 'unauthenticated', 'Inicie sessão para preparar a empresa.');
  }

  const { databases, teams, users } = servicesFor(apiKey);
  const body = readBody(req);
  const tenantId = tenantIdFor(userId);

  let user;
  try {
    user = await users.get({ userId });
  } catch (lookupError) {
    error(`Utilizador não encontrado: ${lookupError.message}`);
    return jsonError(res, 404, 'user_missing', 'Conta não encontrada.');
  }

  const companyName =
    String(body.companyName || (user.prefs && user.prefs.companyName) || user.name || '').trim() ||
    'Kima RH';

  // 1. Equipa (tenant) da empresa.
  try {
    await teams.get({ teamId: tenantId });
  } catch (teamError) {
    if (!isNotFound(teamError)) {
      error(`Falha ao consultar equipa: ${teamError.message}`);
      return jsonError(res, 500, 'team_lookup_failed', 'Não foi possível preparar a empresa.');
    }
    try {
      await teams.create({ teamId: tenantId, name: companyName });
    } catch (createError) {
      // Corrida entre dois pedidos: se a equipa já existe, seguimos.
      if (!(createError instanceof AppwriteException) || createError.code !== 409) {
        error(`Falha ao criar equipa: ${createError.message}`);
        return jsonError(res, 500, 'team_create_failed', 'Não foi possível criar a empresa.');
      }
    }
  }

  // 2. Membership do utilizador (owner da empresa).
  try {
    const memberships = await teams.listMemberships({
      teamId: tenantId,
      queries: [Query.equal('userId', userId)],
    });
    if (memberships.total === 0) {
      await teams.createMembership({
        teamId: tenantId,
        roles: MEMBERSHIP_ROLES,
        email: user.email,
        userId,
      });
    }
  } catch (membershipError) {
    error(`Falha ao associar utilizador à equipa: ${membershipError.message}`);
    return jsonError(res, 500, 'membership_failed', 'Não foi possível associar a conta à empresa.');
  }

  // 3. Documento do tenant (nome/logótipo lidos pelo app do colaborador).
  const documentId = `tenant-${tenantId}`;
  const tenantData = {
    name: companyName,
    slug: tenantId,
    teamId: tenantId,
    status: 'Ativo',
    logoUrl: '',
    version: 1,
    clientUpdatedAt: nowIso(),
    originDevice: 'provision-company',
  };
  const tenantPermissions = [
    `read("team:${tenantId}")`,
    `update("team:${tenantId}")`,
    `delete("team:${tenantId}")`,
  ];

  try {
    await databases.getDocument({
      databaseId: DATABASE_ID,
      collectionId: TENANTS,
      documentId,
    });
  } catch (documentError) {
    if (!isNotFound(documentError)) {
      error(`Falha ao consultar tenant: ${documentError.message}`);
      return jsonError(res, 500, 'tenant_lookup_failed', 'Não foi possível preparar a empresa.');
    }
    try {
      await databases.createDocument({
        databaseId: DATABASE_ID,
        collectionId: TENANTS,
        documentId,
        data: tenantData,
        permissions: tenantPermissions,
      });
    } catch (createError) {
      if (!(createError instanceof AppwriteException) || createError.code !== 409) {
        error(`Falha ao criar tenant: ${createError.message}`);
        return jsonError(res, 500, 'tenant_create_failed', 'Não foi possível criar a empresa.');
      }
    }
  }

  // 4. Preferência com o tenant ativo (fonte de verdade no login).
  try {
    const prefs = { ...(user.prefs || {}), tenantId };
    if (body.companyName) prefs.companyName = companyName;
    if (body.nif) prefs.companyNif = String(body.nif).trim();
    if (body.companyEmail) prefs.companyEmail = String(body.companyEmail).trim().toLowerCase();
    if (typeof body.responsibleName === 'string') {
      prefs.responsibleName = body.responsibleName.trim();
    }
    await users.updatePrefs({ userId, prefs });
  } catch (prefsError) {
    error(`Falha ao gravar preferências: ${prefsError.message}`);
    return jsonError(res, 500, 'prefs_failed', 'Não foi possível guardar a empresa na conta.');
  }

  log(`Empresa ${tenantId} pronta para ${user.email}`);
  return res.json({ ok: true, tenantId });
};
