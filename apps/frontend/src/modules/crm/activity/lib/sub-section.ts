/** Maps a changed field to the form section / sub-section name shown in the feed. */

import {fapSectionTitle, paSectionTitle} from '@liugong/shared';

export function resolveSubSectionName(fieldKey: string, sectionName: string = ''): string {
  const k = (fieldKey || '').toLowerCase();
  const sec = (sectionName || '').toLowerCase();

  if (sec.includes('pre analysis')) {
    if (
      k.includes('project') ||
      k.includes('bowheer') ||
      k.includes('investment') ||
      k.includes('scheme') ||
      k.includes('contractor')
    ) {
      return paSectionTitle('2');
    }
    if (
      k.includes('ubo') ||
      k.includes('group') ||
      k.includes('background') ||
      k.includes('milestone') ||
      k.includes('finco')
    ) {
      return paSectionTitle('3');
    }
    if (
      k.includes('equipment') ||
      k.includes('utilization') ||
      k.includes('liugong') ||
      k.includes('service') ||
      k.includes('fmc') ||
      k.includes('unit')
    ) {
      return paSectionTitle('4');
    }
    if (k.includes('delivery') || k.includes('qa')) {
      return paSectionTitle('5');
    }
    if (
      k.includes('equity') ||
      k.includes('capital') ||
      k.includes('repayment') ||
      k.includes('area') ||
      k.includes('pic') ||
      k.includes('lead')
    ) {
      return paSectionTitle('1');
    }
    return paSectionTitle('7');
  }

  // Customer & PIC mappings
  if (
    k.includes('address') ||
    k.includes('city') ||
    k.includes('province') ||
    k.includes('district') ||
    k.includes('village') ||
    k.includes('rt') ||
    k.includes('rw') ||
    k.includes('postal') ||
    k.includes('phone') ||
    k.includes('email') ||
    k.includes('website') ||
    k.includes('branch') ||
    k.includes('domicile') ||
    k.includes('location')
  ) {
    return fapSectionTitle('fap-preview-sec-company');
  }
  if (k.includes('pic') || k.includes('contact') || k.includes('ktp') || k.includes('idcard')) {
    return fapSectionTitle('fap-preview-sec-pic');
  }
  if (
    k.includes('nib') ||
    k.includes('npwp') ||
    k.includes('category') ||
    k.includes('customerstatus') ||
    k.includes('companyname') ||
    k.includes('companytype') ||
    k.includes('classification')
  ) {
    return fapSectionTitle('fap-preview-sec-header');
  }
  if (
    k.includes('business') ||
    k.includes('deed') ||
    k.includes('repayment') ||
    k.includes('experience') ||
    k.includes('establishment') ||
    k.includes('latestdeed')
  ) {
    return fapSectionTitle('fap-preview-sec-business');
  }
  if (k.includes('segment') || k.includes('role') || k.includes('project')) {
    return fapSectionTitle('fap-preview-sec-projects');
  }
  if (k.includes('share') || k.includes('stakeholder')) {
    return fapSectionTitle('fap-preview-sec-projects');
  }
  if (k.includes('bank')) {
    return fapSectionTitle('fap-preview-sec-banks');
  }
  if (
    k.includes('financing') ||
    k.includes('tenor') ||
    k.includes('downpayment') ||
    k.includes('interest') ||
    k.includes('paymentmethod')
  ) {
    return fapSectionTitle('fap-preview-sec-proposal');
  }
  if (k.includes('unit') || k.includes('equipment')) {
    return fapSectionTitle('fap-preview-sec-proposal');
  }
  if (k.includes('financial') || k.includes('balance') || k.includes('profit')) {
    return fapSectionTitle('fap-preview-sec-financial');
  }
  return fapSectionTitle('fap-preview-sec-header');
}
