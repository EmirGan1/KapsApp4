/** Use the browser download manager, never buffer a multi-GB file in JS. */
export function mediaDownloadUrl(source: string, name: string): string {
  const hashIndex = source.indexOf('#');
  const url = hashIndex < 0 ? source : source.slice(0, hashIndex);
  return `${url}${url.includes('?') ? '&' : '?'}download=${encodeURIComponent(name)}`;
}
