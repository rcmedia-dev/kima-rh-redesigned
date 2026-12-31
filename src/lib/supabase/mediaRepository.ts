/**
 * Imagens no Supabase Storage (bucket `media`, leitura pública).
 * Objetos em `<tenant_id>/<ficheiro>`; escrita só por membros do tenant
 * (RLS no bucket). O snapshot guarda sempre o URL público devolvido por
 * `getPublicUrl`.
 */

import { requireSupabase, SUPABASE_CONFIGURED, SUPABASE_MEDIA_BUCKET_ID } from './client';
import { newId } from '../id';
import { getRemoteTenant } from './tenantContext';

export const isMediaStorageConfigured = () => SUPABASE_CONFIGURED;

const MEDIA_URL_PATTERN = /\/storage\/v1\/object\/public\/media\/(.+)$/;

export function isStorageMediaUrl(url?: string | null): boolean {
  return Boolean(url && MEDIA_URL_PATTERN.test(url));
}

export async function uploadMediaFile(file: File): Promise<string> {
  const supabase = requireSupabase();
  const tenantId = getRemoteTenant() || 'default';
  const ext = file.name.includes('.') ? file.name.split('.').pop() : 'bin';
  const name = `${tenantId}/${newId()}.${ext}`;
  const { error } = await supabase.storage
    .from(SUPABASE_MEDIA_BUCKET_ID)
    .upload(name, file, { upsert: true });
  if (error) throw error;
  const { data } = supabase.storage.from(SUPABASE_MEDIA_BUCKET_ID).getPublicUrl(name);
  return data.publicUrl;
}

export async function deleteMediaFileByUrl(url: string): Promise<void> {
  const match = MEDIA_URL_PATTERN.exec(url);
  if (!match) return;
  try {
    const path = decodeURIComponent(match[1].split('?')[0]);
    await requireSupabase().storage.from(SUPABASE_MEDIA_BUCKET_ID).remove([path]);
  } catch {
    // Ficheiro ja removido ou sem permissao: nao bloqueia o utilizador.
  }
}
