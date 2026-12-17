import {Problem} from '../../../core/domain';
import {hashPassword, verifyPassword} from '../../users/auth/password';

/**
 * The password of a password-protected signed FAP or Pre-analysis (user, 2026-12-16): the file is stored as it was uploaded, with a hash of its
 * password (pdf_password_hash). The password itself is never stored: it is asked again to open or scan the file and checked against the hash.
 */

/** The password a request sent (form field or JSON `pdfPassword`), undefined when none; kept as typed (a space can be part of it). */
export function pdfPasswordOf(body: any): string | undefined {
  const value = body?.pdfPassword;
  return typeof value === 'string' && value !== '' ? value.slice(0, 512) : undefined;
}

export const hashPdfPassword = (password: string) => hashPassword(password);

export const pdfPasswordRequired = () =>
  new Problem(422, 'The PDF is password-protected. Enter its password to open it.', [], undefined, 'PDF_PASSWORD_REQUIRED');

export const pdfPasswordWrong = () => new Problem(422, 'The password is wrong. Try again.', [], undefined, 'PDF_PASSWORD_WRONG');

/** A stored file with a password hash needs the password: refused without it (PDF_PASSWORD_REQUIRED) or when it does not match (PDF_PASSWORD_WRONG). */
export async function checkPdfPassword(hash: string | null | undefined, password: string | undefined): Promise<string | undefined> {
  if (!hash) return undefined;
  if (!password) throw pdfPasswordRequired();
  if (!(await verifyPassword(password, hash))) throw pdfPasswordWrong();
  return password;
}
