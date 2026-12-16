/**
 * Leitura do código QR de ponto apresentado no Kima RH desktop.
 *
 * O código identifica a empresa e expira ao fim da validade configurada pelo
 * RH. A identidade do colaborador vem da sessão, nunca do código.
 */

export interface ScannedAttendanceQr {
  v: 1;
  app: 'kima-rh';
  kind: 'attendance';
  method: 'QR Code';
  tenant: string;
  token: string;
  issuedAt: string;
  expiresAt: string;
}

export type AttendanceQrResult =
  | { ok: true; payload: ScannedAttendanceQr }
  | { ok: false; error: string };

export function parseAttendanceQr(
  raw: string,
  tenantId: string,
  now: number = Date.now()
): AttendanceQrResult {
  let parsed: unknown;

  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'Código QR inválido. Aponte para o código do Kima RH.' };
  }

  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, error: 'Código QR inválido. Aponte para o código do Kima RH.' };
  }

  const payload = parsed as Partial<ScannedAttendanceQr>;

  if (payload.app !== 'kima-rh' || payload.kind !== 'attendance') {
    return { ok: false, error: 'Este código não é um código de ponto do Kima RH.' };
  }

  if (payload.tenant !== tenantId) {
    return { ok: false, error: 'Este código pertence a outra empresa.' };
  }

  const expires = Date.parse(String(payload.expiresAt ?? ''));
  if (!Number.isFinite(expires)) {
    return { ok: false, error: 'Código QR inválido. Peça ao RH um novo código.' };
  }

  // Pequena margem para relógios de telemóvel ligeiramente atrasados; o
  // código continua a ser de curta duração.
  const clockSkewMs = 2 * 60 * 1000;

  if (expires + clockSkewMs <= now) {
    return { ok: false, error: 'Código expirado. Peça ao RH para renovar o código.' };
  }

  return { ok: true, payload: payload as ScannedAttendanceQr };
}
