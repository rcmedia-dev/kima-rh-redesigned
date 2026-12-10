/**
 * Marca da empresa publicada no Appwrite.
 *
 * O documento `tenant-<tenantId>` da coleção `tenants` é a fonte que o app do
 * colaborador lê para mostrar o nome e o logótipo da empresa.
 */

import { AppwriteException } from 'appwrite';
import type { CompanySettings } from '../../mockData';
import { APPWRITE_DATABASE_ID, databases } from './client';
import { getRemoteTenant } from './tenantContext';
import { buildDocumentPermissions } from './permissions';

const DB = APPWRITE_DATABASE_ID;
const tenantDocumentId = () => `tenant-${getRemoteTenant()}`;

/** Publica nome e logótipo; ignora tenants ainda não provisionados. */
export async function pushCompanyBranding(
  settings: Pick<CompanySettings, 'name' | 'logoUrl'>
): Promise<void> {
  try {
    await databases.updateDocument(
      DB,
      'tenants',
      tenantDocumentId(),
      {
        name: settings.name.trim() || 'Kima RH',
        logoUrl: settings.logoUrl ?? '',
        clientUpdatedAt: new Date().toISOString(),
      },
      await buildDocumentPermissions()
    );
  } catch (error) {
    if (error instanceof AppwriteException && error.code === 404) return;
    throw error;
  }
}
