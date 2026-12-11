/** Customer section 03: Business Profile & Deed Legality. */
import {useWorkspace} from '@/modules/crm/applications/components/workspace/WorkspaceContext';
import {calculateAgeYearsMonths} from '@/shared/lib/format';
import {Fields} from '@/shared/ui/Fields';
import {type Field, profileFields, FORM_SECTION} from '@liugong/shared';
import {Eye} from 'lucide-react';
import {AccordionSection} from '@/shared/ui/AccordionSection';
import {fapSectionStep, fapSectionTitle} from '@/modules/crm/fap/lib/fap-section-names';

export function BusinessProfileSection() {
  const {
    draft,
    setDraft,
    openSections,
    setOpenSections,
    activeFieldKey,
    handleTriggerFieldSync,
    handleTriggerSync,
    toggleSection,
    liveEstablishmentDate,
    canEditCustomerPic,
  } = useWorkspace();
  return (
    <AccordionSection
      id="acc-fap-preview-sec-business"
      dataSection="business"
      open={!!openSections['fap-preview-sec-business']}
      onToggle={() => toggleSection('fap-preview-sec-business')}
      step={fapSectionStep('fap-preview-sec-business')}
      title={fapSectionTitle('fap-preview-sec-business')}
      subtitle="Main business sector, operational experience, source of funds, and latest deed number"
      badge={{text: <>{draft.mainBusiness || 'Not filled'}</>, success: !!(draft.mainBusiness)}}
      actions={
        <button
          type="button"
          className="fap-acc-sync-btn"
          title="Sync preview document to this section"
          onClick={e => {
            e.stopPropagation();
            handleTriggerSync('fap-preview-sec-business');
            setOpenSections(s => ({...s, ['fap-preview-sec-business']: true}));
          }}
        >
          <Eye size={12} /> Sync View
        </button>
      }
    >
      <div style={{marginBottom: 14}}>
        <h5 style={{margin: '0 0 6px 0', fontSize: '0.82rem', color: '#1e293b', fontWeight: 700}}>
          Business Experience & Operations
        </h5>
        {(() => {
          const calculatedExp = liveEstablishmentDate
            ? calculateAgeYearsMonths(liveEstablishmentDate)
            : null;
          const operationalValues = {
            ...draft,
            experienceYears: calculatedExp ? String(calculatedExp.years) : (draft.experienceYears ?? ''),
            experienceMonths: calculatedExp
              ? String(calculatedExp.months)
              : (draft.experienceMonths ?? ''),
          };
          const opFields: Field[] = [
            profileFields.find(f => f.key === 'mainBusiness')!,
            profileFields.find(f => f.key === 'repaymentSource')!,
            {...profileFields.find(f => f.key === 'experienceYears')!, type: 'text'},
            {...profileFields.find(f => f.key === 'experienceMonths')!, type: 'text'},
          ].filter(Boolean);
          return (
            <>
              <Fields
                fields={opFields}
                value={operationalValues}
                disabled={!canEditCustomerPic}
                section="business"
                ruleSection={FORM_SECTION.FAP_BUSINESS}
                onFieldFocus={k => handleTriggerFieldSync(k, 'business')}
                activeFieldKey={activeFieldKey}
                onChange={v => {
                  const exp = liveEstablishmentDate
                    ? calculateAgeYearsMonths(liveEstablishmentDate)
                    : null;
                  setDraft({
                    ...v,
                    experienceYears: exp ? exp.years : (v.experienceYears ?? draft.experienceYears ?? 0),
                    experienceMonths: exp
                      ? exp.months
                      : (v.experienceMonths ?? draft.experienceMonths ?? 0),
                  });
                }}
              />
              <small style={{color: '#64748b', fontSize: '0.72rem', display: 'block', marginTop: 6}}>
                * Experience years & months are calculated automatically from the Establishment Deed Date
              </small>
            </>
          );
        })()}
      </div>
      <div style={{borderTop: '1px dashed #e2e8f0', paddingTop: 14}}>
        <h5 style={{margin: '0 0 6px 0', fontSize: '0.82rem', color: '#1e293b', fontWeight: 700}}>
          Amendment Deed Legal Summary
        </h5>
        <Fields
          fields={profileFields.filter(f => ['latestDeedNo', 'latestDeedDate'].includes(f.key))}
          value={draft}
          disabled={!canEditCustomerPic}
          section="business"
                ruleSection={FORM_SECTION.FAP_BUSINESS}
          onFieldFocus={k => handleTriggerFieldSync(k, 'business')}
          activeFieldKey={activeFieldKey}
          onChange={v => {
            const exp = calculateAgeYearsMonths(liveEstablishmentDate);
            setDraft({...v, experienceYears: exp.years, experienceMonths: exp.months});
          }}
        />
        {liveEstablishmentDate && (
          <small style={{color: '#94a3b8', fontSize: '0.72rem', display: 'block', marginTop: 4}}>
            Latest deed synced automatically from the Legal tab.
          </small>
        )}
      </div>
    </AccordionSection>
  );
}
