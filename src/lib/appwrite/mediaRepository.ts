/**
 * Imagens no Appwrite Storage.
 *
 * O bucket `media` é público para leitura (as fotos aparecem no app do
 * colaborador sem sessão extra) e só a equipa da empresa pode escrever.
 * O snapshot guarda sempre o URL devolvido por `getFileView`.
 */

import { ID } from 'appwrite';
import { APPWRITE_MEDIA_BUCKET_ID, storage } from './client';

/** Verdadeiro quando o Appwrite está configurado neste build. */
export const isMediaStorageConfigured = () =>
  Boolean(import.meta.env.VITE_APPWRITE_ENDPOINT && import.meta.env.VITE_APPWRITE_PROJECT_ID);

/** Envia uma imagem e devolve o URL público de visualização. */
export async function uploadMediaFile(file: File): Promise<string> {
  const created = await storage.createFile(APPWRITE_MEDIA_BUCKET_ID, ID.unique(), file);
  return storage.getFileView(APPWRITE_MEDIA_BUCKET_ID, created.$id).toString();
}

const MEDIA_URL_PATTERN = /\/storage\/buckets\/([^/]+)\/files\/([^/]+)/;

/** Verdadeiro quando o URL pertence a um ficheiro do nosso Storage. */
export function isStorageMediaUrl(url?: string | null): boolean {
  return Boolean(url && MEDIA_URL_PATTERN.test(url));
}

/** Apaga o ficheiro remoto referenciado pelo URL (falhas são ignoradas). */
export async function deleteMediaFileByUrl(url: string): Promise<void> {
  const match = MEDIA_URL_PATTERN.exec(url);
  if (!match) return;

  try {
    await storage.deleteFile(match[1], match[2]);
  } catch {
    // Ficheiro já removido ou sem permissão: não bloqueia o utilizador.
  }
}
