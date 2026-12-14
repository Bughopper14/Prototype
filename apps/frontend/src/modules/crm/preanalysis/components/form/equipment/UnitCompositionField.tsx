/** Current unit composition (the shared EntryTable) with the total of the quantities. */
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {EntryTable, type EntryTableColumn} from '@/shared/ui/EntryTable';

const COLUMNS: EntryTableColumn[] = [
  {key: 'kategoriAset', label: 'Asset Category', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-ASSET-CATEGORY'},
  {key: 'brand', label: 'Brand', width: '25%', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-BRAND'},
  {key: 'qty', label: 'Qty', width: '18%', type: 'number', align: 'right', code: 'PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION-QTY'},
];

export function UnitCompositionField() {
  const {totalUnits, data, updateField, scrollToPreviewElement, reqMark} = usePreAnalysisContext();
  return (
    <EntryTable
      id="preana-form-unitComposition"
      dataField="PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION"
      title={`Current Unit Composition (Total: ${totalUnits} units)`}
      titleExtra={reqMark('PRE-ANALYSIS-FORM.EQUIPMENT-POSSIBILITY-OF-SUCCESS.UNIT-COMPOSITION')}
      columns={COLUMNS}
      rows={data.unitComposition || []}
      onChange={next => updateField('unitComposition', next)}
      newRow={() => ({kategoriAset: '', brand: '', qty: 0})}
      addLabel="+ Add Unit"
      onFocus={() => scrollToPreviewElement('preana-preview-cell-unitComposition')}
      footer={
        <tr>
          <td style={{padding: '6px 8px'}}>TOTAL</td>
          <td></td>
          <td style={{padding: '6px 8px', textAlign: 'right'}}>{totalUnits}</td>
          <td></td>
        </tr>
      }
    />
  );
}
