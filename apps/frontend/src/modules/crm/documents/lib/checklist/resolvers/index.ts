/** One resolver per document code; each fills in the source and availability of that document. */
import type {ResolverContext} from '@/modules/crm/documents/lib/checklist/types';
import {resolveFap} from '@/modules/crm/documents/lib/checklist/resolvers/fap';
import {resolveNib} from '@/modules/crm/documents/lib/checklist/resolvers/nib';
import {resolveDeed} from '@/modules/crm/documents/lib/checklist/resolvers/deed';
import {resolveNpwp} from '@/modules/crm/documents/lib/checklist/resolvers/npwp';
import {resolvePreanalysis} from '@/modules/crm/documents/lib/checklist/resolvers/preanalysis';
import {resolveFinancials} from '@/modules/crm/documents/lib/checklist/resolvers/financials';
import {resolveBank} from '@/modules/crm/documents/lib/checklist/resolvers/bank';
import {resolveQuotation} from '@/modules/crm/documents/lib/checklist/resolvers/quotation';
import {resolveContract} from '@/modules/crm/documents/lib/checklist/resolvers/contract';
import {resolveLegalOpinion} from '@/modules/crm/documents/lib/checklist/resolvers/legal-opinion';
import {resolveIclf} from '@/modules/crm/documents/lib/checklist/resolvers/iclf';
import {resolveKtpPassport, resolveNpwpEkitas} from '@/modules/crm/documents/lib/checklist/resolvers/stakeholder-identity';

export const RESOLVERS: Record<string, (ctx: ResolverContext) => void> = {
  'KTP-PASSPORT': resolveKtpPassport,
  'NPWP-EKITAS': resolveNpwpEkitas,
  FAP: resolveFap,
  NIB: resolveNib,
  DEED: resolveDeed,
  NPWP: resolveNpwp,
  PREANALYSIS: resolvePreanalysis,
  FINANCIALS: resolveFinancials,
  BANK: resolveBank,
  QUOTATION: resolveQuotation,
  CONTRACT: resolveContract,
  'LEGAL-OPINION': resolveLegalOpinion,
  ICLF: resolveIclf,
};
