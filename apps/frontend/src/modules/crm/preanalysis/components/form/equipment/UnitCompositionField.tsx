/** Current unit composition (the shared EntryTable) with the total of the quantities. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {EntryTable, type EntryTableColumn} from '@/shared/ui/EntryTable';

const COLUMNS: EntryTableColumn[] = [
  {key: 'kategoriAset', label: 'Asset Category', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-ASSET-CATEGORY'},
  {key: 'brand', label: 'Brand', width: '25%', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-BRAND'},
  {key: 'qty', label: 'Qty', width: '18%', type: 'number', blankWhenEmpty: true, align: 'right', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-QTY'},
];

export function UnitCompositionField() {
  const {totalUnits, data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  const hasQty = (data.unitComposition || []).some(
    u => u.qty !== '' && u.qty !== null && u.qty !== undefined,
  );
  return (
    <EntryTable
      id="preana-form-unitComposition"
      dataField="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION"
      title={hasQty ? `Current Unit Composition (Total: ${totalUnits} units)` : 'Current Unit Composition'}
      titleExtra={reqMark('PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION')}
      columns={COLUMNS}
      rows={data.unitComposition || []}
      onChange={next => updateField('unitComposition', next)}
      newRow={() => ({kategoriAset: '', brand: '', qty: ''})}
      addLabel="+ Add Unit"
      onFocus={() => scrollToPreviewElement('preana-preview-cell-unitComposition')}
      footer={
        <tr>
          <td style={{padding: '6px 8px'}}>TOTAL</td>
          <td></td>
          <td style={{padding: '6px 8px', textAlign: 'right'}}>{hasQty ? totalUnits : ''}</td>
          <td></td>
        </tr>
      }
    />
  );
}
