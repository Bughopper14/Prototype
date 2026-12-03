/** Select bound to a master-data list, used by every form field with master options. */
import {masterGroups, masterKey} from '@liugong/shared';
import {useMemo} from 'react';
import {resolveMasterItem, sortedMasterEntries} from '../catalog/entries';
import {useMasterData} from '../catalog/store';

export function MasterSelect({
  fieldKey,
  value,
  record,
  disabled,
  required,
  onChange,
  onFocus,
}: {
  fieldKey: string;
  value: string;
  record: any;
  disabled: boolean;
  required?: boolean;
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
  const hasSelectedInChoices = useMemo(
    () => (selectedValue ? choices.some(x => x.value === selectedValue) : true),
    [choices, selectedValue],
  );
  const optionNodes = useMemo(
    () =>
      choices.map(x => (
        <option key={x.value} value={x.value}>
          {x.name}
        </option>
      )),
    [choices],
  );
  // Every master field stores the master value (codes; ids for province / city / district / village).
  const select = (id: string) => onChange(id);
  return (
    <select
      required={required}
      disabled={disabled}
      value={selectedValue}
      onFocus={onFocus}
      onChange={e => select(e.target.value)}
    >
      {/* a required field has no empty choice in the list (the blank only shows until something is chosen); an optional one can be cleared */}
      <option value="" disabled={required} hidden={required}></option>
      {selectedValue && !hasSelectedInChoices && (
        <option value={selectedValue}>
          {existing?.name || value}
          {existing && !existing.active ? ' (Inactive)' : ''}
        </option>
      )}
      {optionNodes}
    </select>
  );
}
