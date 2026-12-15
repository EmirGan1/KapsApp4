export const UPLOAD_CHUNK_BYTES = 768 * 1024;
export const UPLOAD_FILE_BYTES = 300 * 1024 * 1024;

export const EMIRGAN_UPLOAD_FILE_BYTES = 20 * 1024 * 1024 * 1024;
export function getUploadFileLimit(username?: unknown): number {
  return typeof username === 'string' && username.trim().toLowerCase() === 'emirgan'
    ? EMIRGAN_UPLOAD_FILE_BYTES : UPLOAD_FILE_BYTES;
}
export function currentUploadFileLimit(): number {
  return getUploadFileLimit(typeof localStorage === 'undefined' ? undefined : localStorage.getItem('lan_username'));
}
export function uploadLimitMessage(limit: number): string {
  return `Bir dosya en fazla ${limit === EMIRGAN_UPLOAD_FILE_BYTES ? '20 GB' : '300 MB'} olabilir.`;
}
