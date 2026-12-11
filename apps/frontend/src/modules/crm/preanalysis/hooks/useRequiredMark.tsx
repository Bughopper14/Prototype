/** Red asterisk for the fields the mandatory rules of Master Data ask for. */
import {isFieldMandatory, useMandatoryRules} from '@/shared/master-data';
import {RequiredAsterisk} from '@/shared/ui/RequiredStar';

export function useRequiredMark() {
  const mandatoryRules = useMandatoryRules();

  /** `code` is the field code (crm_master_form_fields.code, PRE-ANALYSIS-FORM.section.field). */
  const reqMark = (code: string) => {
    const isReq = isFieldMandatory(mandatoryRules, code);
    return isReq ? <RequiredAsterisk style={{display: 'inline', lineHeight: 1, verticalAlign: 'baseline'}} /> : null;
  };

  return {reqMark};
}

