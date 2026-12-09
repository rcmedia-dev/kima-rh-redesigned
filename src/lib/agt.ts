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
 * A chamada é feita no processo Rust (Tauri) porque o Portal do Contribuinte
 * depende de cookies de sessão JSF e não expõe cabeçalhos CORS.
 */
export async function lookupAgtCompany(nif: string): Promise<AgtCompany> {
  if (!isDesktop()) {
    throw new Error(
      'A consulta real à AGT só está disponível na aplicação desktop. Inicie o Kima RH no computador.'
    );
  }

  try {
    const { invoke } = await import('@tauri-apps/api/core');
    return await invoke<AgtCompany>('consultar_nif_agt', { nif });
  } catch (error) {
    if (typeof error === 'string') throw new Error(error);
    throw new Error('Não foi possível consultar o NIF junto da AGT. Tente novamente.');
  }
}
