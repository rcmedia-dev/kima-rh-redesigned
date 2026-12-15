import { createHash } from 'node:crypto';
import {
  AppwriteException,
  Client,
  Databases,
  ID,
  Query,
  Teams,
  Users,
} from 'node-appwrite';

/**
 * acceptInvite — valida um convite, cria a conta Appwrite, liga-a ao
 * colaborador e adiciona o utilizador à equipa (tenant) do convite.
 *
 * Variáveis de ambiente (a API key é injetada pelo runtime da Function):
 *   APPWRITE_FUNCTION_API_ENDPOINT | APPWRITE_ENDPOINT
 *   APPWRITE_FUNCTION_PROJECT_ID   | APPWRITE_PROJECT_ID
 *   APPWRITE_FUNCTION_API_KEY      | APPWRITE_API_KEY
 *   DATABASE_ID (opcional, por omissão kima_rh)
 *   RESEND_API_KEY (opcional — se ausente, o e-mail de boas-vindas é ignorado)
 *   RESEND_FROM_EMAIL (opcional — remetente verificado no Resend)
 */

const DATABASE_ID = process.env.DATABASE_ID || 'kima_rh';
const INVITES = 'invites';
const EMPLOYEES = 'employees';
const MEMBERSHIP_ROLES = ['colaborador'];

const endpoint =
  process.env.APPWRITE_FUNCTION_API_ENDPOINT ||
  process.env.APPWRITE_FUNCTION_ENDPOINT ||
  process.env.APPWRITE_ENDPOINT ||
  '';
const project =
  process.env.APPWRITE_FUNCTION_PROJECT_ID || process.env.APPWRITE_PROJECT_ID || '';

/**
 * A chave efémera da Function é injetada no header `x-appwrite-key` em runtime
 * (a env `APPWRITE_FUNCTION_API_KEY` só existe durante o build).
 */
const runtimeApiKey = (req) => {
  const headers = req?.headers;
  if (headers && typeof headers === 'object') {
    for (const [key, value] of Object.entries(headers)) {
      if (key.toLowerCase() === 'x-appwrite-key' && value) return String(value);
    }
  }
  return process.env.APPWRITE_FUNCTION_API_KEY || process.env.APPWRITE_API_KEY || '';
};

const servicesFor = (apiKey) => {
  const client = new Client();
  if (endpoint) client.setEndpoint(endpoint);
  if (project) client.setProject(project);
  if (apiKey) client.setKey(apiKey);
  return {
    databases: new Databases(client),
    users: new Users(client),
    teams: new Teams(client),
  };
};

const nowIso = () => new Date().toISOString();

const hashToken = (token) => createHash('sha256').update(token).digest('hex');

const readBody = (req) => {
  if (req.bodyJson && typeof req.bodyJson === 'object') return req.bodyJson;

  if (typeof req.body === 'string' && req.body.trim()) {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }

  if (req.body && typeof req.body === 'object') return req.body;
  return {};
};

const passwordProblem = (password) => {
  if (typeof password !== 'string' || password.length < 8) {
    return 'A palavra-passe deve ter pelo menos 8 caracteres.';
  }
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'A palavra-passe deve incluir letras e números.';
  }
  return null;
};

const jsonError = (res, status, code, message) =>
  res.json({ ok: false, code, error: message }, status);

const isAppwriteError = (error) => error instanceof AppwriteException;

// --- E-mail de boas-vindas ao portal (Resend) -------------------------------
const resendApiKey = () => process.env.RESEND_API_KEY || '';
const resendFromEmail = () =>
  process.env.RESEND_FROM_EMAIL || 'Kima RH <onboarding@resend.dev>';

const escapeHtml = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const sendPortalWelcomeEmail = async ({ to, name }) => {
  const apiKey = resendApiKey();
  if (!apiKey || !to) return { sent: false, reason: 'not_configured' };
  const subject = 'Bem-vindo ao portal Kima RH';
  const html = `<!DOCTYPE html>
<html lang="pt"><head><meta charset="utf-8"></head><body style="font-family:Arial,sans-serif;color:#1f2937;line-height:1.5;">
  <h2 style="color:#0ea5e9;">Bem-vindo, ${escapeHtml(name || 'colaborador')}!</h2>
  <p>A sua conta no portal Kima RH foi criada com sucesso.</p>
  <p>Pode iniciar sessão com o e-mail <strong>${escapeHtml(to)}</strong> e a palavra-passe que definiu.</p>
  <p style="margin-top:24px;font-size:12px;color:#6b7280;">Se não reconhece este e-mail, contacte o seu RH.</p>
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

  const { databases, users, teams } = servicesFor(apiKey);
  const body = readBody(req);
  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const requestedName = typeof body.name === 'string' ? body.name.trim() : '';

  if (!token) {
    return jsonError(res, 400, 'token_required', 'Indique o código de convite.');
  }

  const passwordIssue = passwordProblem(password);
  if (passwordIssue) {
    return jsonError(res, 400, 'weak_password', passwordIssue);
  }

  let invite;
  try {
    const response = await databases.listDocuments({
      databaseId: DATABASE_ID,
      collectionId: INVITES,
      queries: [Query.equal('tokenHash', hashToken(token)), Query.limit(1)],
    });
    invite = response.documents[0];
  } catch (lookupError) {
    error(`Falha ao procurar convite: ${lookupError.message}`);
    return jsonError(res, 500, 'lookup_failed', 'Não foi possível validar o convite.');
  }

  if (!invite) {
    return jsonError(
      res,
      404,
      'invalid_token',
      'Código de convite inválido. Confirme o código recebido do RH.'
    );
  }

  if (invite.status === 'Aceite') {
    return jsonError(res, 409, 'already_used', 'Este convite já foi utilizado.');
  }

  if (invite.status === 'Revogado') {
    return jsonError(res, 410, 'revoked', 'Este convite foi revogado pelo RH.');
  }

  if (invite.status === 'Expirado' || Date.parse(invite.expiresAt) < Date.now()) {
    if (invite.status !== 'Expirado') {
      try {
        await databases.updateDocument({
          databaseId: DATABASE_ID,
          collectionId: INVITES,
          documentId: invite.$id,
          data: { status: 'Expirado' },
        });
      } catch (updateError) {
        log(`Não foi possível marcar convite como expirado: ${updateError.message}`);
      }
    }
    return jsonError(res, 410, 'expired', 'Este convite expirou. Peça ao RH um novo convite.');
  }

  if (invite.status !== 'Pendente') {
    return jsonError(res, 409, 'invalid_status', 'Este convite já não está disponível.');
  }

  let employee;
  try {
    employee = await databases.getDocument({
      databaseId: DATABASE_ID,
      collectionId: EMPLOYEES,
      documentId: invite.employeeId,
    });
  } catch (lookupError) {
    error(`Colaborador do convite não encontrado: ${lookupError.message}`);
    return jsonError(
      res,
      404,
      'employee_missing',
      'O colaborador associado a este convite já não existe. Contacte o RH.'
    );
  }

  if (employee.tenantId && employee.tenantId !== invite.tenantId) {
    return jsonError(res, 409, 'tenant_mismatch', 'Convite inválido para esta empresa.');
  }

  if (employee.accountUserId) {
    return jsonError(
      res,
      409,
      'already_linked',
      'Este colaborador já tem uma conta de portal ativa.'
    );
  }

  const email = String(invite.email || employee.email || '').trim().toLowerCase();
  if (!email) {
    return jsonError(res, 400, 'email_missing', 'O convite não tem um e-mail válido.');
  }

  const name = requestedName || String(employee.name || '').trim() || email.split('@')[0];

  let user;
  try {
    user = await users.create({ userId: ID.unique(), email, password, name });
  } catch (createError) {
    if (isAppwriteError(createError) && createError.code === 409) {
      return jsonError(
        res,
        409,
        'email_exists',
        'Já existe uma conta com este e-mail. Contacte o RH para ligar a conta existente.'
      );
    }
    error(`Falha ao criar conta: ${createError.message}`);
    return jsonError(res, 500, 'account_failed', 'Não foi possível criar a conta.');
  }

  let membership;
  try {
    membership = await teams.createMembership({
      teamId: invite.tenantId,
      roles: MEMBERSHIP_ROLES,
      email,
      userId: user.$id,
    });
  } catch (membershipError) {
    error(`Falha ao adicionar à equipa: ${membershipError.message}`);
    await users.delete({ userId: user.$id }).catch(() => undefined);
    return jsonError(
      res,
      500,
      'membership_failed',
      'Conta criada, mas não foi possível associá-la à empresa. Contacte o RH.'
    );
  }

  // O tenant fica na conta: é o valor que o app mobile usa em todas as
  // queries. Sem ele, o colaborador cairia no tenant por omissão do build.
  try {
    await users.updatePrefs({
      userId: user.$id,
      prefs: { ...(user.prefs || {}), tenantId: invite.tenantId },
    });
  } catch (prefsError) {
    error(`Falha ao gravar o tenant nas preferências: ${prefsError.message}`);
    await teams
      .deleteMembership({ teamId: invite.tenantId, membershipId: membership.$id })
      .catch(() => undefined);
    await users.delete({ userId: user.$id }).catch(() => undefined);
    return jsonError(
      res,
      500,
      'prefs_failed',
      'Não foi possível associar a conta à empresa. Contacte o RH.'
    );
  }

  const acceptedAt = nowIso();

  try {
    await databases.updateDocument({
      databaseId: DATABASE_ID,
      collectionId: EMPLOYEES,
      documentId: invite.employeeId,
      data: {
        accountUserId: user.$id,
        clientUpdatedAt: acceptedAt,
        originDevice: 'accept-invite',
      },
    });
  } catch (linkError) {
    error(`Falha ao ligar conta ao colaborador: ${linkError.message}`);
    await teams
      .deleteMembership({ teamId: invite.tenantId, membershipId: membership.$id })
      .catch(() => undefined);
    await users.delete({ userId: user.$id }).catch(() => undefined);
    return jsonError(
      res,
      500,
      'link_failed',
      'Não foi possível ligar a conta ao colaborador. Contacte o RH.'
    );
  }

  try {
    await databases.updateDocument({
      databaseId: DATABASE_ID,
      collectionId: INVITES,
      documentId: invite.$id,
      data: {
        status: 'Aceite',
        acceptedAt,
        acceptedByUserId: user.$id,
      },
    });
  } catch (inviteUpdateError) {
    // A conta já está criada e ligada; o convite fica pendente para o RH
    // poder reconciliar, mas o colaborador já pode entrar.
    error(`Falha ao marcar convite como aceite: ${inviteUpdateError.message}`);
  }

  // E-mail de boas-vindas ao portal (não bloqueante).
  try {
    const result = await sendPortalWelcomeEmail({ to: email, name });
    if (result.sent) {
      log(`E-mail de boas-vindas enviado para ${email}.`);
    } else {
      log('RESEND_API_KEY não configurada — e-mail de boas-vindas ignorado.');
    }
  } catch (emailError) {
    error(`Falha ao enviar e-mail de boas-vindas: ${emailError.message}`);
  }

  log(`Convite ${invite.$id} aceite por ${email} (${user.$id}).`);

  return res.json({ ok: true, userId: user.$id, email });
};
