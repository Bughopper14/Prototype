/** Static files are served from /public at the site root. */
export function getStaticAssetUrl(relativePath: string): string {
  return relativePath.startsWith('/') ? relativePath : `/${relativePath}`;
}
