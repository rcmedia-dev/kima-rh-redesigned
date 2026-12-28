// Edge Function: aceite de convite do portal do colaborador.
//
// Valida o token (guardado como hash SHA-256 em `invites`), cria a conta
// Supabase Auth e chama `accept_invite_membership` (SECURITY DEFINER) para
// criar a membership no tenant do convite, marcar o convite como aceite e
// ligar o `accountUserId` ao colaborador.
//
// A chave service_role só existe aqui (variáveis do Supabase). Nunca vai
// para o cliente.
//
// Publicar: supabase functions deploy accept-invite --no-verify-jwt
// (o convidado ainda não tem sessão, por isso a verificação JWT fica off).

import { createClient } from 'jsr:@supabase/supabase-js@2';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });

const sha256Hex = async (value: string): Promise<string> => {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
};

const passwordProblem = (password: string): string | null => {
  if (password.length < 8) return 'A palavra-passe deve ter pelo menos 8 caracteres.';
  if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
    return 'A palavra-passe deve incluir letras e números.';
  }
  return null;
};

interface InviteRow {
  id: string;
  tenant_id: string;
  data: Record<string, unknown>;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (req.method !== 'POST') return json(405, { ok: false, error: 'Método não permitido.' });

  let body: { token?: unknown; password?: unknown; name?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: 'Pedido inválido.' });
  }

  const token = typeof body.token === 'string' ? body.token.trim() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const name = typeof body.name === 'string' ? body.name.trim() : '';

  if (!token) return json(400, { ok: false, error: 'Indique o código de convite.' });
  const problem = passwordProblem(password);
  if (problem) return json(400, { ok: false, error: problem });

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  if (!url || !serviceKey) {
    return json(500, { ok: false, error: 'Serviço de convites não configurado.' });
  }
  const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

  try {
    const tokenHash = await sha256Hex(token);

    const { data: inviteData, error: inviteError } = await admin
      .from('invites')
      .select('id, tenant_id, data')
      .filter('data->>tokenHash', 'eq', tokenHash)
      .is('deleted_at', null)
      .limit(1)
      .maybeSingle();
    if (inviteError) throw inviteError;

    const invite = inviteData as unknown as InviteRow | null;
    if (!invite) {
      return json(404, { ok: false, error: 'Convite inválido. Peça um novo convite ao RH.' });
    }

    const status = String(invite.data?.status ?? 'Pendente');
    const expiresAt = String(invite.data?.expiresAt ?? '');
    const email = String(invite.data?.email ?? '').trim().toLowerCase();

    if (status !== 'Pendente') {
      return json(409, {
        ok: false,
        error: status === 'Aceite' ? 'Este convite já foi utilizado.' : 'Este convite já não é válido.',
      });
    }
    if (!expiresAt || Date.parse(expiresAt) < Date.now()) {
      return json(410, { ok: false, error: 'O convite expirou. Peça um novo convite ao RH.' });
    }
    if (!email) {
      return json(422, { ok: false, error: 'O convite não tem e-mail associado.' });
    }

    const inviteName = typeof invite.data?.name === 'string' ? invite.data.name.trim() : '';
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { name: name || inviteName || email.split('@')[0] },
    });
    if (createError || !created.user) {
      const message = createError?.message ?? '';
      if (/already|registered|exists/i.test(message)) {
        return json(409, {
          ok: false,
          error: 'Já existe uma conta com este e-mail. Inicie sessão ou recupere a palavra-passe.',
        });
      }
      return json(400, { ok: false, error: 'Não foi possível criar a conta. Tente novamente.' });
    }

    const userId = created.user.id;
    const { data: tenantId, error: acceptError } = await admin.rpc('accept_invite_membership', {
      p_token_hash: tokenHash,
      p_user_id: userId,
      p_user_email: email,
    });

    if (acceptError) {
      // Não deixar uma conta criada sem empresa.
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      const code = acceptError.message ?? '';
      const friendly =
        code.includes('invite_expired')
          ? 'O convite expirou. Peça um novo convite ao RH.'
          : code.includes('invite_not_pending')
            ? 'Este convite já não é válido.'
            : 'Não foi possível validar o convite. Tente novamente.';
      return json(400, { ok: false, error: friendly });
    }

    return json(200, {
      ok: true,
      userId,
      email,
      tenantId: typeof tenantId === 'string' ? tenantId : invite.tenant_id,
    });
  } catch (error) {
    console.error('[accept-invite] erro', error);
    return json(500, { ok: false, error: 'Não foi possível validar o convite. Tente novamente.' });
  }
});
