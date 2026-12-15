import { isDesktop } from './db/client';

/** Dados de um contribuinte devolvidos pelo Portal do Contribuinte da AGT. */
export interface AgtCompany {
  nif: string;
  name: string;
  tipo: string;
  estado: string;
  inadimplente: string;
  regimeIva: string;
  residenteFiscal: boolean;
  residenteLabel: string;
}

/**
 * Consulta um NIF junto da AGT.
 *
 * No desktop, a chamada é feita no processo Rust (Tauri) porque o Portal
 * do Contribuinte depende de cookies de sessão JSF e não expõe cabeçalhos
 * CORS. Na web, o navegador chama a função do servidor em /api/agt-nif,
 * que faz a mesma consulta por trás.
 */
export async function lookupAgtCompany(nif: string): Promise<AgtCompany> {
  if (isDesktop()) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<AgtCompany>('consultar_nif_agt', { nif });
    } catch (error) {
      if (typeof error === 'string') throw new Error(error);
      throw new Error('Não foi possível consultar o NIF junto da AGT. Tente novamente.');
    }
  }

  const response = await fetch('/api/agt-nif', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ nif }),
  }).catch(() => {
    throw new Error('Não foi possível consultar o NIF junto da AGT. Tente novamente.');
  });

  const data = (await response.json().catch(() => null)) as
    | (AgtCompany & { error?: string })
    | { error?: string }
    | null;

  if (!response.ok) {
    throw new Error(
      data && 'error' in data && typeof data.error === 'string' && data.error
        ? data.error
        : 'Não foi possível consultar o NIF junto da AGT. Tente novamente.'
    );
  }

  if (!data || typeof data !== 'object' || !('name' in data)) {
    throw new Error('Não foi possível consultar o NIF junto da AGT. Tente novamente.');
  }

  return data as AgtCompany;
}
