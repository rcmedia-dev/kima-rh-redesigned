import { AppwriteException } from 'appwrite';
import { APPWRITE_DATABASE_ID, databases } from './client';
import { getRemoteTenant } from './tenantContext';
import { buildDocumentPermissions } from './permissions';

/**
 * Configuração de ponto partilhada com o app do colaborador.
 *
 * O desktop é a fonte de verdade: ao guardar a configuração na tela de
 * Frequência, publica um documento por empresa que o mobile lê para saber se
 * deve abrir o leitor de QR ou mostrar as instruções do biométrico.
 */

const DB = APPWRITE_DATABASE_ID;
const COLLECTION = 'attendance_settings';

const remoteEnabled = Boolean(
  import.meta.env.VITE_APPWRITE_ENDPOINT?.trim() &&
    import.meta.env.VITE_APPWRITE_PROJECT_ID?.trim()
);

export interface AttendancePointSettings {
  method: 'Biométrico' | 'QR Code';
  qrValiditySeconds: number;
  autoDeductions: boolean;
}

const dataFor = (settings: AttendancePointSettings) => ({
  tenantId: getRemoteTenant(),
  method: settings.method,
  qrValiditySeconds: Math.max(15, settings.qrValiditySeconds),
  autoDeductions: settings.autoDeductions,
  version: 1,
  clientUpdatedAt: new Date().toISOString(),
  originDevice: 'desktop',
  deletedAt: null,
});

const isMissing = (error: unknown) =>
  error instanceof AppwriteException && (error.code === 404 || error.code === 400);

/** Publica a configuração de ponto (cria ou atualiza o documento da empresa). */
export async function pushAttendancePointSettings(
  settings: AttendancePointSettings
): Promise<void> {
  if (!remoteEnabled) return;

  const data = dataFor(settings);

  try {
    await databases.updateDocument(DB, COLLECTION, getRemoteTenant(), data, await buildDocumentPermissions());
  } catch (error) {
    if (!isMissing(error)) throw error;
    await databases.createDocument(DB, COLLECTION, getRemoteTenant(), data, await buildDocumentPermissions());
  }
}
