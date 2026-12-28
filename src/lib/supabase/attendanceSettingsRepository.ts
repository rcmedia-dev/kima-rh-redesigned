import { SUPABASE_CONFIGURED } from './client';
import { upsertDocument } from './db';
import { getRemoteTenant } from './tenantContext';

/**
 * Configuração de ponto partilhada com o app do colaborador.
 *
 * O desktop é a fonte de verdade: ao guardar a configuração na tela de
 * Frequência, publica um documento por empresa que o mobile lê para saber se
 * deve abrir o leitor de QR ou mostrar as instruções do biométrico.
 */

const COLLECTION = 'attendance_settings';

const remoteEnabled = SUPABASE_CONFIGURED;

export interface AttendancePointSettings {
  enabled: boolean;
  method: 'Biométrico' | 'QR Code';
  qrValiditySeconds: number;
  autoDeductions: boolean;
}

const dataFor = (settings: AttendancePointSettings) => ({
  tenantId: getRemoteTenant(),
  enabled: settings.enabled,
  method: settings.method,
  qrValiditySeconds: Math.max(15, settings.qrValiditySeconds),
  autoDeductions: settings.autoDeductions,
  version: 1,
  clientUpdatedAt: new Date().toISOString(),
  originDevice: 'desktop',
  deletedAt: null,
});

/** Publica a configuração de ponto (cria ou atualiza o documento da empresa). */
export async function pushAttendancePointSettings(
  settings: AttendancePointSettings
): Promise<void> {
  if (!remoteEnabled) return;

  await upsertDocument(COLLECTION, getRemoteTenant(), dataFor(settings));
}
