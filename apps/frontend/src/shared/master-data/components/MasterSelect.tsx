/** Select bound to a master-data list, used by every form field with master options. */
import {ClearableSelect, type ClearableSelectOption} from '@/shared/ui/ClearableSelect';
import {masterGroups, masterKey} from '@liugong/shared';
import {useMemo} from 'react';
import {resolveMasterItem, sortedMasterEntries} from '../catalog/entries';
import {useMasterData} from '../catalog/store';

const MAX_VISIBLE_OPTIONS: Record<string, number> = {
  postalCode: 3,
  city: 5,
  cityRegency: 5,
  district: 5,
  village: 5,
};

const SEARCHABLE_GROUPS = new Set(['province', 'city', 'district', 'village', 'postalCode']);

export function MasterSelect({
  fieldKey,
  dataField,
  value,
  record,
  disabled,
  required,
  ariaInvalid,
  ariaLabel,
  onChange,
  onFocus,
}: {
  ariaLabel?: string;
  fieldKey: string;
  /** The data-field of the select: the field code (form.section.field) when the field has one; the key otherwise. */
  dataField?: string;
  value: string;
  record: any;
  disabled: boolean;
  required?: boolean;
  ariaInvalid?: boolean;
  onChange: (v: string) => void;
  onFocus?: () => void;
}) {
  const data = useMasterData();
  const groupKey = masterKey(fieldKey);
  const group = masterGroups.find(g => g.key === groupKey)!;
  const choices = sortedMasterEntries(data, fieldKey, record);
  // A stored value may be the master value or (from OCR) a name; prefer active matches when resolving names.
  const existing = useMemo(() => resolveMasterItem(data, group.key, value, true), [data, group.key, value]);
  const selectedValue = existing?.value || value;
  const options = useMemo<ClearableSelectOption[]>(() => {
    const list: ClearableSelectOption[] = choices.map(x => ({value: x.value, label: x.name}));
    if (selectedValue && !choices.some(x => x.value === selectedValue)) {
      list.unshift({
        value: selectedValue,
        label: `${existing?.name || value}${existing && !existing.active ? ' (Inactive)' : ''}`,
      });
    }
    return list;
  }, [choices, selectedValue, existing, value]);

  return (
    <ClearableSelect
      dataField={dataField || fieldKey}
      ariaLabel={ariaLabel}
      required={required}
      ariaInvalid={ariaInvalid}
      disabled={disabled}
      value={selectedValue}
      options={options}
      maxVisibleOptions={MAX_VISIBLE_OPTIONS[fieldKey]}
      searchable={SEARCHABLE_GROUPS.has(group.key)}
      onFocus={onFocus}
      onChange={onChange}
    />
  );
}
