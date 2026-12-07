/** The short role label of an approval step, for the stepper of the checklist. */
export function getShortRoleLabel(step: any, idx: number): string {
  if (step.isPicMarketing || step.is_pic_marketing) return 'PIC MKT';

  const auth = (step.authority || step.authorityName || step.code || '').trim();
  if (auth) {
    // Regex extract role code right before _APPROVE, _REVIEW, _VERIFY (e.g. CRM_FAP-FORM_CA_APPROVE -> CA)
    const m = auth.match(/_([A-Za-z0-9]+)_(?:APPROVE|APPROVAL|REVIEW|VERIFY)$/i) || auth.match(/_([A-Za-z0-9]+)$/i);
    if (m && m[1]) {
      const code = m[1].toUpperCase();
      if (code === 'LEGAL') return 'Legal';
      if (code === 'MANAGEMENT') return 'Mgmt';
      if (code === 'PIC' || code === 'MARKETING' || code === 'MKT') return 'PIC MKT';
      return code;
    }
  }

  // Fallback checks on authority / authorityName / step.name / step.code
  const text = `${step.authorityName || ''} ${step.authority || ''} ${step.name || ''} ${step.code || ''}`.toUpperCase();
  if (text.includes('PIC') && (text.includes('MARKETING') || text.includes('MKT'))) return 'PIC MKT';
  if (text.includes('PIC MARKETING') || text.includes('MARKETING PIC') || text.includes('PIC MKT')) return 'PIC MKT';
  if (text.includes('MARKETING') || text.includes('MKT')) return 'PIC MKT';
  if (text.includes('PIC')) return 'PIC MKT';
  if (text.includes('CA') || text.includes('CREDIT')) return 'CA';
  if (text.includes('BP') || text.includes('BUSINESS PARTNER')) return 'BP';
  if (text.includes('BS') || text.includes('BUSINESS SUPPORT')) return 'BS';
  if (text.includes('LEGAL')) return 'Legal';
  if (text.includes('MANAGEMENT') || text.includes('MGMT')) return 'Mgmt';
  if (text.includes('RISK')) return 'Risk';
  if (text.includes('BM') || text.includes('BRANCH')) return 'BM';
  if (text.includes('BOD') || text.includes('DIRECTOR')) return 'BOD';

  const levelNum = step.order ?? step.sortOrder ?? (idx + 1);
  return `L${levelNum}`;
}
