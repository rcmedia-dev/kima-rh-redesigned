/**
 * Ponte do desktop: ouve os comandos do telemóvel pareado e devolve o
 * resultado. Usa Realtime Broadcast em canais privados (`companion:<pairId>`).
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { getDeviceId } from '../device';
import { requireSupabase, SUPABASE_CONFIGURED } from '../supabase/client';
import {
  COMPANION_CHANNEL_PREFIX,
  listDesktopPairings,
  sha256Hex,
} from './pairing';

export interface CompanionResultPayload {
  reqId: string;
  ok: boolean;
  text: string;
}

interface CommandPayload {
  reqId?: unknown;
  text?: unknown;
  secret?: unknown;
}

interface ChannelEntry {
  channel: RealtimeChannel;
  secretHash: string | null;
}

const isResultPayload = (value: unknown): value is CompanionResultPayload => {
  if (!value || typeof value !== 'object') return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.reqId === 'string' &&
    typeof payload.ok === 'boolean' &&
    typeof payload.text === 'string'
  );
};

/**
 * Liga a ponte no desktop. `handler` recebe o texto do telemóvel e devolve a
 * resposta que aparece no telemóvel (normalmente depois de `sendQuery`).
 * Devolve a função de limpeza.
 */
export async function startDesktopBridge(
  handler: (text: string) => Promise<CompanionResultPayload>,
): Promise<() => void> {
  if (!SUPABASE_CONFIGURED) return () => {};

  const supabase = requireSupabase();
  try {
    await supabase.realtime.setAuth();
  } catch {
    // Sem token explícito: a biblioteca usa a sessão atual.
  }

  const desktopDeviceId = getDeviceId();
  const entries = new Map<string, ChannelEntry>();
  let closed = false;
  let refreshing: Promise<void> | null = null;
  let queue: Promise<void> = Promise.resolve();

  const sendResult = async (pairId: string, payload: CompanionResultPayload) => {
    const entry = entries.get(pairId);
    if (!entry) return;
    try {
      await entry.channel.send({ type: 'broadcast', event: 'result', payload });
    } catch {
      // Canal fechou entretanto: o telemóvel mostra o tempo limite.
    }
  };

  const runCommand = async (pairId: string, payload: CommandPayload) => {
    const reqId = typeof payload.reqId === 'string' ? payload.reqId : '';
    const text = typeof payload.text === 'string' ? payload.text.trim() : '';
    const secret = typeof payload.secret === 'string' ? payload.secret : '';
    if (!reqId || !text) return;

    const entry = entries.get(pairId);
    // Valida o segredo do telemóvel pareado (só o hash está na base de dados).
    if (entry?.secretHash) {
      const matches = (await sha256Hex(secret)) === entry.secretHash;
      if (!matches) return;
    }

    // Um comando de cada vez, para não cruzar respostas no assistente.
    queue = queue.then(async () => {
      if (closed) return;
      try {
        const result = await handler(text);
        await sendResult(pairId, { ...result, reqId });
      } catch {
        await sendResult(pairId, {
          reqId,
          ok: false,
          text: 'Não consegui concluir o pedido. Tente de novo.',
        });
      }
    });
  };

  const subscribePairing = (pairId: string, secretHash: string | null) => {
    const existing = entries.get(pairId);
    if (existing) {
      existing.secretHash = secretHash;
      return;
    }
    const channel = supabase
      .channel(`${COMPANION_CHANNEL_PREFIX}${pairId}`, {
        config: { private: true, broadcast: { self: false } },
      })
      .on('broadcast', { event: 'command' }, (message) => {
        if (closed) return;
        const payload = (message as { payload?: CommandPayload })?.payload;
        if (payload) void runCommand(pairId, payload);
      })
      .subscribe((status, error) => {
        if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[Companheiro] canal do telemóvel indisponível.', error);
        }
      });
    entries.set(pairId, { channel, secretHash });
  };

  const refresh = async () => {
    if (closed) return;
    if (refreshing) {
      await refreshing;
      return;
    }
    refreshing = (async () => {
      try {
        const pairings = await listDesktopPairings(desktopDeviceId);
        if (closed) return;
        const activeIds = new Set(pairings.map((pairing) => pairing.id));
        for (const pairing of pairings) {
          subscribePairing(pairing.id, pairing.phoneSecretHash);
        }
        for (const [pairId, entry] of entries) {
          if (activeIds.has(pairId)) continue;
          entries.delete(pairId);
          void supabase.removeChannel(entry.channel);
        }
      } catch (error) {
        console.warn('[Companheiro] não foi possível listar os pareamentos.', error);
      } finally {
        refreshing = null;
      }
    })();
    await refreshing;
  };

  await refresh();

  // Ouve mudanças nos pareamentos deste desktop para ligar o canal logo que o
  // telemóvel confirma o QR (ou desligar quando for revogado).
  const watchChannel = supabase
    .channel(`companion-watch-${desktopDeviceId}-${Date.now()}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'companion_pairings',
        filter: `desktop_device_id=eq.${desktopDeviceId}`,
      },
      () => {
        void refresh();
      },
    )
    .subscribe();

  return () => {
    closed = true;
    for (const entry of entries.values()) {
      void supabase.removeChannel(entry.channel);
    }
    entries.clear();
    void supabase.removeChannel(watchChannel);
  };
}

export { isResultPayload };
