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
 *   DEFAULT_TENANT_ID (opcional, por omissão kima-demo) — tenant das contas legadas
 *   RESEND_API_KEY (opcional — se ausente, o e-mail de boas-vindas é ignorado)
 *   RESEND_FROM_EMAIL (opcional — remetente verificado no Resend)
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

// --- E-mail de boas-vindas (Resend) -----------------------------------------
// O envio é opcional: se RESEND_API_KEY não estiver definida na Function, o
// provisionamento segue normalmente e apenas regista um aviso. Isto permite
// manter o fluxo a funcionar no plano Free sem serviço de e-mail configurado.
const resendApiKey = () => process.env.RESEND_API_KEY || '';
const resendFromEmail = () =>
  process.env.RESEND_FROM_EMAIL || 'Kima RH <onboarding@resend.dev>';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const sendWelcomeEmail = async ({ to, name, companyName }) => {
  const apiKey = resendApiKey();
  if (!apiKey || !to) return { sent: false, reason: 'not_configured' };
  const subject = `Bem-vindo ao ${companyName || 'Kima RH'}`;
  const html = `<!DOCTYPE html>
<html lang="pt"><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;color:#1f2937;line-height:1.5;">
  <h2 style="color:#0ea5e9;">Bem-vindo, ${escapeHtml(name || 'colaborador')}!</h2>
  <p>A sua conta na <strong>${escapeHtml(companyName || 'Kima RH')}</strong> está pronta.</p>
  <p>Pode iniciar sessão na aplicação Kima RH com o e-mail <strong>${escapeHtml(to)}</strong> e a palavra-passe que definiu no registo.</p>
  <p style="margin-top:24px;font-size:12px;color:#6b7280;">Se não reconhece este e-mail, ignore-o.</p>
</body></html>`;
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: resendFromEmail(), to: [to], subject, html }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`Resend ${response.status}: ${detail}`);
  }
  return { sent: true };
};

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

  // Guarda: nunca sobrescrever um tenant já atribuído. Isto impede que clientes
  // antigos (que chamavam provisionamento em cada login) apaguem o tenant e
  // deixem de ver os dados. Devolve o tenant existente sem criar empresa nova.
  const storedTenant =
    typeof (user.prefs && user.prefs.tenantId) === 'string'
      ? String(user.prefs.tenantId).trim()
      : '';
  if (storedTenant) {
    log(`Tenant já definido para ${user.email}: ${storedTenant}`);
    return res.json({ ok: true, tenantId: storedTenant });
  }

  // Contas criadas antes do multi-tenant (piloto) pertencem ao tenant por
  // omissão (kima-demo). Não provisionar empresa nova para elas.
  const LEGACY_CUTOFF = Date.parse('2026-12-10T00:00:00.000Z');
  const isLegacy =
    !user.$createdAt || Date.parse(user.$createdAt) < LEGACY_CUTOFF;
  const fallbackTenant = process.env.DEFAULT_TENANT_ID || 'kima-demo';
  if (isLegacy) {
    try {
      const prefs = { ...(user.prefs || {}), tenantId: fallbackTenant };
      await users.updatePrefs({ userId, prefs });
    } catch (prefsError) {
      error(`Falha ao gravar preferências (conta legada): ${prefsError.message}`);
    }
    log(`Conta legada ${user.email} → tenant ${fallbackTenant}`);
    return res.json({ ok: true, tenantId: fallbackTenant });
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

  // 5. E-mail de boas-vindas (não bloqueante: falha não reverte o provisionamento).
  try {
    const result = await sendWelcomeEmail({
      to: user.email,
      name: user.name,
      companyName,
    });
    if (result.sent) {
      log(`E-mail de boas-vindas enviado para ${user.email}.`);
    } else {
      log('RESEND_API_KEY não configurada — e-mail de boas-vindas ignorado.');
    }
  } catch (emailError) {
    error(`Falha ao enviar e-mail de boas-vindas: ${emailError.message}`);
  }

  log(`Empresa ${tenantId} pronta para ${user.email}`);
  return res.json({ ok: true, tenantId });
};
