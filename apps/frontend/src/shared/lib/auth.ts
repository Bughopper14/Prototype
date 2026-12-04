

export function hasAuthority(u: any, authorityName: string): boolean {
  if (!u || !authorityName) return false;
  const target = authorityName.toLowerCase().trim();
  if (Array.isArray(u.authorities)) {
    return u.authorities.some((a: string) => String(a).toLowerCase().trim() === target);
  }
  return false;
}

export function hasAnyAuthority(u: any, ...authorities: string[]): boolean {
  return authorities.some(authority => hasAuthority(u, authority));
}
