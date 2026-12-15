/**
 * Marca da empresa publicada no Supabase.
 *
 * O documento `tenant-<tenantId>` da é a fonte que o app do
 * colaborador lê para mostrar o nome e o logótipo da empresa.
 */

import type { CompanySettings } from '../../mockData';
import { updateDocument } from './db';
import { getRemoteTenant } from './tenantContext';

const tenantDocumentId = () => getRemoteTenant();

/** Publica nome e logótipo; ignora tenants ainda não provisionados. */
export async function pushCompanyBranding(
  settings: Pick<CompanySettings, 'name' | 'logoUrl'>
): Promise<void> {
  // updateDocument ignora silenciosamente quando a linha ainda nao existe.
  await updateDocument('tenants', tenantDocumentId(), {
    name: settings.name.trim() || 'Kima RH',
    logoUrl: settings.logoUrl ?? '',
    clientUpdatedAt: new Date().toISOString(),
  });
}
