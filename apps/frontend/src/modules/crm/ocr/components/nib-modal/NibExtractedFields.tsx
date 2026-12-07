/** Right half: editable fields read from the NIB. */
import {NibIssueDateField} from '@/modules/crm/ocr/components/nib-modal/fields/NibIssueDateField';
import {NibContactFields} from '@/modules/crm/ocr/components/nib-modal/fields/NibContactFields';
import {NibRegionFields} from '@/modules/crm/ocr/components/nib-modal/fields/NibRegionFields';
import {NibFullAddressField} from '@/modules/crm/ocr/components/nib-modal/fields/NibFullAddressField';
import {NibStreetField} from '@/modules/crm/ocr/components/nib-modal/fields/NibStreetField';
import {NibCompanyNameField} from '@/modules/crm/ocr/components/nib-modal/fields/NibCompanyNameField';
import {NibNumberField} from '@/modules/crm/ocr/components/nib-modal/fields/NibNumberField';

export function NibExtractedFields() {
  return (
    <div
      style={{
        flex: '1 1 0',
        overflowY: 'auto',
        paddingRight: '8px',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        minHeight: 0,
      }}
    >
      {/* FIELD 1: NIB NUMBER */}
      <NibNumberField />

      {/* FIELD 2: COMPANY NAME */}
      <NibCompanyNameField />

      {/* FIELD 3: COMPANY FULL ADDRESS */}
      <NibFullAddressField />

      {/* FIELD: STREET PART OF THE ADDRESS (what is applied to the application) */}
      <NibStreetField />

      {/* ADMINISTRATIVE REGIONS (ALL IN ENGLISH, CLEAN 2-COLUMN GRID) */}
      <NibRegionFields />

      {/* FIELD: EMAIL & PHONE NUMBER */}
      <NibContactFields />

      {/* FIELD: TANGGAL TERBIT NIB */}
      <NibIssueDateField />
    </div>
  );
}
