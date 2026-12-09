import type { AttendanceMethod } from '../mockData';

/**
 * Configuração e código QR do registo de ponto.
 *
 * O desktop mostra um código rotativo; o app do colaborador lê o código e
 * regista a entrada/saída na base de dados partilhada. O código identifica a
 * empresa e expira ao fim da validade configurada, para não ser reaproveitado.
 */

export interface AttendanceQrPayload {
  v: 1;
  app: 'kima-rh';
  kind: 'attendance';
  method: 'QR Code';
  tenant: string;
  token: string;
  issuedAt: string;
  expiresAt: string;
}

/** Validades oferecidas na configuração (segundos). */
export const ATTENDANCE_QR_VALIDITY_OPTIONS = [30, 60, 120, 300];

export const ATTENDANCE_METHOD_OPTIONS: { value: AttendanceMethod; label: string }[] = [
  { value: 'QR Code', label: 'Código QR' },
  { value: 'Biométrico', label: 'Biométrico' },
];

/** Gera um token aleatório (não previsível) para cada código QR. */
export function attendanceToken(): string {
  const bytes = new Uint8Array(16);

  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }

  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function createAttendanceQrPayload(input: {
  tenantId: string;
  validitySeconds: number;
  now?: number;
}): AttendanceQrPayload {
  const issued = input.now ?? Date.now();
  const validitySeconds = Math.max(15, input.validitySeconds);

  return {
    v: 1,
    app: 'kima-rh',
    kind: 'attendance',
    method: 'QR Code',
    tenant: input.tenantId,
    token: attendanceToken(),
    issuedAt: new Date(issued).toISOString(),
    expiresAt: new Date(issued + validitySeconds * 1000).toISOString(),
  };
}

export const attendanceQrText = (payload: AttendanceQrPayload): string =>
  JSON.stringify(payload);
