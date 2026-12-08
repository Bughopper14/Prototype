/** The Pre-analysis Documents tab: upload, then the data comparison table, the focus view and the side-by-side view (the counterpart of FapRedesignView). */
import {useEffect, useMemo, useState} from 'react';
import {usePaComparison} from '@/modules/crm/preanalysis/comparison/hooks/usePaComparison';
import {PaComparisonContext} from '@/modules/crm/preanalysis/comparison/hooks/PaComparisonContext';
import {PaComparisonTableView} from '@/modules/crm/preanalysis/comparison/studio/PaComparisonTableView';
import {PaEmptyUploadView} from '@/modules/crm/preanalysis/comparison/studio/PaEmptyUploadView';
import {PaFileHeaderCard} from '@/modules/crm/preanalysis/comparison/studio/PaFileHeaderCard';
import {PaFocusDocumentView} from '@/modules/crm/preanalysis/comparison/studio/PaFocusDocumentView';
import {PaSideBySideView} from '@/modules/crm/preanalysis/comparison/studio/PaSideBySideView';
import {PaUploadHistoryModal} from '@/modules/crm/preanalysis/comparison/studio/PaUploadHistoryModal';

export function PaRedesignView({
  a,
  user,
  onChange,
  notify,
  onOpenChecklist,
}: {
  a: any;
  user: any;
  onChange: (updated: any) => void;
  notify: (msg: string, tone?: 'info' | 'error') => void;
  onOpenChecklist?: () => void;
}) {
  const studio = usePaComparison({a, user, onChange, notify});
  const {comparison, rows, files, error} = studio;
  const [viewMode, setViewMode] = useState<'comparison' | 'side-by-side'>('comparison');
  const [statusFilter, setStatusFilter] = useState<'all' | 'diff' | 'match'>('diff');
  const [sectionFilter, setSectionFilter] = useState<string>('all');
  const [focusedField, setFocusedField] = useState<string | null>(null);

  // Reset the sub-view when switching applications
  useEffect(() => {
    setViewMode('comparison');
    setStatusFilter('diff');
    setSectionFilter('all');
    setFocusedField(null);
  }, [a.id]);

  // With no difference at all the matches are listed
  useEffect(() => {
    if (comparison && rows.length > 0 && rows.every(r => r.status === 'match') && statusFilter === 'diff') setStatusFilter('all');
    // the filter is reset only when the number of rows changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [comparison, rows.length]);

  const focusList = useMemo(
    () => (statusFilter === 'diff' ? rows.filter(r => r.status !== 'match') : statusFilter === 'match' ? rows.filter(r => r.status === 'match') : rows),
    [rows, statusFilter],
  );

  return (
    <PaComparisonContext.Provider value={studio}>
      <div className="evidence-studio-container">
        {error && (
          // the tab bar already leaves 28px under it: the banner moves up so the gap above it is about the gap below it
          <div className="error" role="alert" style={{margin: '-18px 0 14px'}}>
            {error}
          </div>
        )}
        {files.length === 0 ? (
          <PaEmptyUploadView onOpenChecklist={onOpenChecklist} />
        ) : (
          <div className="fap-r2-wrap">
            <PaFileHeaderCard />
            {focusedField ? (
              <PaFocusDocumentView rows={focusList.length ? focusList : rows} focusedField={focusedField} onSelectField={setFocusedField} onBack={() => setFocusedField(null)} />
            ) : viewMode === 'comparison' ? (
              <PaComparisonTableView
                rows={rows}
                statusFilter={statusFilter}
                setStatusFilter={setStatusFilter}
                sectionFilter={sectionFilter}
                setSectionFilter={setSectionFilter}
                onSelectRow={row => setFocusedField(row.field)}
                viewMode={viewMode}
                setViewMode={setViewMode}
              />
            ) : (
              <PaSideBySideView rows={rows} viewMode={viewMode} setViewMode={setViewMode} />
            )}
          </div>
        )}
        <PaUploadHistoryModal />
      </div>
    </PaComparisonContext.Provider>
  );
}
