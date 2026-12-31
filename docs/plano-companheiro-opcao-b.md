# Companheiro Kima no telemóvel — Opção B (conta do colaborador)

Estado: **planeado para depois**. A Opção A (mesma conta no telemóvel e no
desktop) é a que está implementada. Este documento guarda o que falta para
permitir que o telemóvel use a **conta do colaborador** (portal) e o desktop
use a **conta de RH**.

## Objectivo

- O desktop (conta `rh`/`owner`, ou `rh` com permissão de assistente) mostra o
  QR em Configurações → Telemóvel.
- O telemóvel pertence ao colaborador e já está ligado com a **conta dele**
  (a mesma do portal do colaborador).
- O QR é gerado pelo desktop, mas confirmado pelo telemóvel com uma conta
  diferente. O pareamento guarda as duas contas.
- O colaborador fala no telemóvel e o assistente executa no desktop, **sem
  nunca dar ao telemóvel mais permissões do que a conta do colaborador tem**.

Caso de uso: posto de trabalho partilhado (RH) e colaborador com telemóvel
próprio, sem microfone no desktop.

## Diferenças face à Opção A

| Aspecto | Opção A (feita) | Opção B (este plano) |
| --- | --- | --- |
| Conta no telemóvel | Igual ao desktop | Conta do colaborador |
| `redeem_companion_pairing` | Exige `user_id = auth.uid()` | Aceita membro do mesmo `tenant` com permissão |
| Canal Realtime | Dono = `auth.uid()` | Autorização por `tenant_id` + pareamento |
| Permissões | As do desktop | Mínimo entre desktop e telemóvel |
| Ecrã no telemóvel | `#/companion` (antes do portal) | Entrada dentro do portal do colaborador |

## 1. Base de dados (nova migração)

Ficheiro sugerido: `supabase/migrations/YYYYMMDD000000_companion_collaborator.sql`.

1. Colunas novas em `public.companion_pairings`:
   - `phone_user_id uuid references auth.users(id) on delete cascade`
   - `phone_member_role text`
   - `created_by_user_id uuid` (conta do desktop; `user_id` passa a ser o dono
     do pareamento, ou seja, o desktop)
   - `allowed_permissions jsonb` (cópia das permissões efetivas combinadas)
2. Constraint: `phone_user_id` pode ser diferente de `user_id`.
3. Função `public.create_companion_pairing(...)`:
   - Mantém-se para o desktop. Pode continuar a exigir que o desktop seja
     membro do tenant e tenha permissão de usar o assistente.
   - Guarda `tenant_id`, `desktop_device_id` e `user_id` (desktop).
4. Nova função `public.redeem_companion_pairing_as_member(...)`:
   - Confirma que `auth.uid()` é membro de `tenant_memberships` do
     `tenant_id` do pareamento.
   - Confirma que o QR ainda é válido (`used_at is null`, `expires_at > now()`,
     `revoked_at is null`).
   - Grava `phone_user_id = auth.uid()`, `phone_secret_hash`,
     `phone_device_id`, `used_at`, e renova `expires_at` para 30 dias.
   - Devolve `pair_id`, `tenant_id`, `desktop_device_id`, e o papel do
     telemóvel.
   - Recusa quando o colaborador não tem permissão de usar o assistente.
5. Política de RLS em `companion_pairings`:
   - Leitura para o dono (`user_id = auth.uid()`) e para o telemóvel pareado
     (`phone_user_id = auth.uid()`).
6. `public.is_companion_topic(p_topic)`:
   - Mantém o canal privado, mas autoriza se `auth.uid()` for o do desktop ou
     o do telemóvel do pareamento ativo.
7. `revoke_companion_pairing`: qualquer uma das duas contas pode revogar.
8. `touch_companion_pairing`: valida `phone_user_id = auth.uid()` e o hash do
   segredo do telemóvel.

### Permissões efetivas

Como o assistente corre no desktop (com os dados de RH), é obrigatório
restringir o que a conta do colaborador pode pedir:

- No `redeem`, guardar as permissões do telemóvel.
- No desktop, antes de executar, calcular a interseção:
  `min(permissões do desktop, permissões do telemóvel)`.
- O `runAssistantQuery` já recebe `permissions` no contexto. Passar a
  interseção em vez das permissões do desktop quando o pedido vier do
  companheiro.
- Por omissão, a conta `employee` só deve conseguir consultar dados próprios
  (ponto, férias, recibos, escalas) e nunca aprovações, folha ou equipa.
- Guardar no log de atividade uma entrada do tipo `companion.command` com
  `pair_id`, conta do telemóvel e conta que executou.

## 2. Cliente (TypeScript)

Ficheiros a alterar ou criar:

- `src/lib/companion/pairing.ts`
  - Tipos com `phoneUserId`, `createdByUserId`.
  - `redeemPairing` escolhe a RPC conforme o modo:
    - Se o utilizador autenticado for membro do tenant e diferente do dono,
      usa `redeem_companion_pairing_as_member`.
    - Caso contrário, mantém a RPC da Opção A.
  - `listActivePairings` passa a mostrar também o telemóvel (conta/e-mail ou
    nome do colaborador) e o papel.
- `src/lib/companion/bridge.ts`
  - Sem alterações estruturais: o segredo do telemóvel continua a validar o
    comando.
  - Passar a receber o `phoneMemberRole` e as permissões efetivas do
    pareamento para o `handler`.
  - No `AssistantContext`, aplicar a interseção de permissões quando o pedido
    vem de `Telemóvel (colaborador)`.
- `src/components/CompanionMobile.tsx`
  - O ecrã já funciona com qualquer conta autenticada.
  - Textos adaptados: "Conectado ao computador de RH" e aviso de que as ações
    respeitam as permissões do colaborador.
- `src/App.tsx`
  - Hoje o ecrã `#/companion` é tratado **antes** do ramo
    `user.role === 'employee'`. Na Opção B mantém-se, mas o `CompanionMobile`
    deve ser autorizado a aparecer também a contas `employee`.
  - Adicionar entrada no portal do colaborador: "Assistente no computador"
    (visível quando existe pareamento ativo ou quando o URL tem `?pair=`).
- `src/components/CompanionPanel.tsx`
  - Lista de telemóveis mostra o colaborador ligado.
  - Botão "Desligar" continua disponível para o desktop.

## 3. Segurança

- O QR deixa de ser "só para a minha conta". O código continua a ser de uso
  único, curto (5 min) e só o desktop autenticado o gera. Um colaborador só
  se liga se **ler o QR** mostrado no desktop, ou seja, com o consentimento
  de quem está no posto.
- Cada comando do telemóvel é validado pelo segredo do pareamento.
- A conta do telemóvel nunca recebe a sessão do desktop. Só envia texto e
  recebe a resposta.
- O colaborador não pode ler dados de RH pelo canal: o canal só transporta o
  comando e a resposta; os dados ficam no desktop.
- Revogação imediata quando o colaborador sai da empresa: a RPC de revogação
  deve ser chamada ao remover o membro da equipa
  (`src/lib/supabase/team.ts`) e no `handleLogout`.
- Limpar pareamentos quando o colaborador é desligado da conta.

## 4. Fases de implementação

1. Migração SQL + funções + políticas realtime (Opção B).
2. Ajustar `pairing.ts` e testes unitários (mesma conta vs membro do tenant).
3. Permissões efetivas no `AssistantContext` e testes do motor com interseção.
4. Painel do desktop: mostrar o colaborador ligado.
5. Ecrã do telemóvel dentro do portal + entrada "Assistente no computador".
6. Testes: desktop RH + telemóvel colaborador (duas contas reais ou duas
   sessões Supabase em perfis de browser diferentes).
   - Colaborador sem permissão de folha pede "folha do mês" → resposta de
     acesso restrito no telemóvel, sem dados.
   - Colaborador pede "os meus recibos" → funciona.
   - Desktop desliga o telemóvel → comando seguinte falha com mensagem clara.
7. Actualizar este documento e `docs/plano-tts-piper-kima-rh.md` se a voz no
   telemóvel for também implementada.

## Decisões abertas

- Se a conta `employee` deve ver o ecrã no portal ou apenas por URL do QR.
  (Sugestão: no portal, em "Perfil" ou menu, só quando há pareamento ativo.)
- Se o assistente deve responder em voz alta no telemóvel (Piper na PWA) ou
  só mostrar texto. (Sugestão: manter texto no telemóvel; voz só no desktop na
  primeira versão.)
- Limite de telemóveis por desktop (ex.: 3 ativos) para manter a lista simples
  e evitar abusos no plano free do Supabase.
