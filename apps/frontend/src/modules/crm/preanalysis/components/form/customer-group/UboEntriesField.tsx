/** The UBOs (ultimate beneficial owners) of the customer: one numbered box per UBO with the name and, below it, the date of birth (the shared EntryCards). */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import type {UboItem} from '@/modules/crm/preanalysis/lib/types';
import {EntryCards, type EntryCardField} from '@/shared/ui/EntryCards';
import {normalizeBirthDate} from '@/shared/lib/dates';

const FIELDS: EntryCardField[] = [
  // the characters a name may have are business rules of the field (Master Data), no filter of its own
  {key: 'name', label: 'Name', code: 'PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.UBO-NAME'},
  {
    key: 'dateOfBirth',
    label: 'Date of Birth',
    type: 'date',
    code: 'PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.UBO-DATE-OF-BIRTH',
  },
];
const asDate = (raw?: string) =>
  normalizeBirthDate(raw || '') ||
  (/^\d{4}-\d{2}-\d{2}$/.test(String(raw || '').trim()) ? String(raw).trim() : '');
const blank = (): UboItem => ({
  id: `ubo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  name: '',
  dateOfBirth: '',
});

export function UboEntriesField() {
  const {data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <EntryCards
      id="preana-form-uboInfo"
      dataField="PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.UBO-INFO"
      title="UBO (Ultimate Beneficiary Owner)"
      titleExtra={reqMark('PRE-ANALYSIS-FORM.CUSTOMER-GROUP-BACKGROUND.UBO-INFO')}
      itemName="UBO"
      fields={FIELDS}
      rows={Array.isArray(data.uboInfo) ? data.uboInfo : []}
      onChange={next => updateField('uboInfo', next)}
      newRow={blank}
      onFocus={() => scrollToPreviewElement('preana-preview-cell-uboInfo')}
      valueOf={(f, row) => (f.type === 'date' ? asDate(row[f.key]) : row[f.key] || '')}
    />
  );
}
