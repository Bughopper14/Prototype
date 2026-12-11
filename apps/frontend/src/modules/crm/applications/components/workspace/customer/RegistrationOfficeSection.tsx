/** Customer section 02: Registration Office & Domicile. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {masterDisplayValue, useMasterData} from '@/shared/master-data';
import {Fields} from '@/shared/ui/Fields';
import {profileFields, FORM_SECTION} from '@liugong/shared';
import {Eye} from 'lucide-react';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function RegistrationOfficeSection() {
  const {
    draft,
    setDraft,
    openSections,
    setOpenSections,
    activeFieldKey,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    canEditCustomerPic,
  } = useWorkspace();
  const master = useMasterData();
  const resolvedCity = masterDisplayValue(master, 'city', draft.city) || draft.city;
  const resolvedBranch = draft.branchCode ? masterDisplayValue(master, 'branchCode', draft.branchCode) : '';

  return (
    <AccordionSection
      id="acc-fap-preview-sec-company"
      dataSection="company"
      open={!!openSections['fap-preview-sec-company']}
      onToggle={() => toggleSection('fap-preview-sec-company')}
      step={fapSectionStep('fap-preview-sec-company')}
      title={fapSectionTitle('fap-preview-sec-company')}
      subtitle="Application branch, domicile ownership, full address, and official contact"
      badge={{text: <>{draft.city ? `${resolvedCity} (${resolvedBranch || 'Branch'})` : 'Not filled'}</>, success: !!(draft.city && (draft.companyAddress || draft.companyFullAddress))}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-company');
            setOpenSections(s => ({...s, ['fap-preview-sec-company']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
    >
      <div style={{marginBottom: 14}}>
        <h5 style={{margin: '0 0 6px 0', fontSize: '0.82rem', color: '#1e293b', fontWeight: 700}}>
          Office & Branch Status
        </h5>
        <Fields
          fields={profileFields.filter(f => ['branchCode', 'locationStatus'].includes(f.key))}
          value={draft}
          disabled={!canEditCustomerPic}
          section="company"
          ruleSection={FORM_SECTION.FAP_REGISTRATION}
          onFieldFocus={k => handleTriggerFieldSync(k, 'company')}
          activeFieldKey={activeFieldKey}
          onChange={setDraft}
        />
      </div>
      <div style={{borderTop: '1px dashed #e2e8f0', paddingTop: 14}}>
        <h5 style={{margin: '0 0 6px 0', fontSize: '0.82rem', color: '#1e293b', fontWeight: 700}}>
          Office Address & Official Contact
        </h5>
        <Fields
          fields={profileFields.filter(f =>
            [
              'companyFullAddress',
              'companyAddress',
              'province',
              'city',
              'district',
              'village',
              'rt',
              'rw',
              'postalCode',
              'phoneFax',
              'email',
              'website',
            ].includes(f.key),
          )}
          value={draft}
          disabled={!canEditCustomerPic}
          section="company"
          ruleSection={FORM_SECTION.FAP_REGISTRATION}
          onFieldFocus={k => handleTriggerFieldSync(k, 'company')}
          activeFieldKey={activeFieldKey}
          onChange={setDraft}
        />
      </div>
    </AccordionSection>
  );
}
