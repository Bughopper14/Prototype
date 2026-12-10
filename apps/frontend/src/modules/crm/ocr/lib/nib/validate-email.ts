/** Company email check for the NIB form: a message for the user, or '' when the email is fine or empty. */
export function validateCompanyEmail(email?: string): string {
  if (!email || !email.trim()) return '';
  const val = email.trim();
  if (!val.includes('@'))
    return 'Invalid email format (must contain @ and a company domain, e.g. name@company.com)';
  const parts = val.split('@');
  if (parts.length !== 2 || !parts[0] || !parts[1])
    return 'Incomplete email (needs a user name before @ and a domain name after @)';
  const domainParts = parts[1].split('.');
  if (domainParts.length < 2 || domainParts.some(p => !p) || domainParts[domainParts.length - 1].length < 2)
    return 'Invalid email domain (must be a full domain, e.g. @company.com or @company.co.id)';
  if (!/^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9]+([.-][a-zA-Z0-9]+)*\.[a-zA-Z]{2,}$/.test(val))
    return 'Invalid email format (contains characters not allowed in a company email)';
  return '';
}
