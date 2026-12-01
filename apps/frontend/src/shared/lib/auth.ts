

/** The server decides who is an administrator (session: isAdmin / role ADMIN). */
export function checkIsAdmin(u: any): boolean {
  return Boolean(u?.isAdmin || u?.role === 'ADMIN');
}

export function hasAuthority(u: any, authorityName: string): boolean {
  if (!u) return false;
  if (checkIsAdmin(u)) return true;
  if (!authorityName) return false;
  const target = authorityName.toLowerCase().trim();
  if (u.role && String(u.role).toLowerCase().trim() === target) return true;
  if (u.displayRole && String(u.displayRole).toLowerCase().trim() === target) return true;
  if (u.role && target.includes(`(${String(u.role).toLowerCase().trim()})`)) return true;
  if (Array.isArray(u.authorities)) {
    return u.authorities.some((a: string) => String(a).toLowerCase().trim() === target);
  }
  return false;
}
