

import {grantsAuthority} from '@liugong/shared';

export function hasAuthority(u: any, authorityName: string): boolean {
  if (!u || !authorityName) return false;
  return grantsAuthority(u.authorities, authorityName);
}

export function hasAnyAuthority(u: any, ...authorities: string[]): boolean {
  return authorities.some(authority => hasAuthority(u, authority));
}
