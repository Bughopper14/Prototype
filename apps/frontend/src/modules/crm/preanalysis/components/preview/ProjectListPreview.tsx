/** Project lists and the investment plan as they appear in the live document. */
import {projectStartText} from '@liugong/shared';
import {ensureProjectGroups} from '@/modules/crm/preanalysis/lib/projects';
import type {PreAnalysisData} from '@/modules/crm/preanalysis/lib/types';
import {renderRichHtml} from '@/modules/crm/preanalysis/components/RichHtml';
import {currentMasterData} from '@/shared/master-data/catalog/store';

/** `idPrefix` (currentProjects ...) gives each head project block (`preana-preview-cell-<idPrefix>-<group>`, the compared value) and its lines a cell id: `preana-preview-cell-<idPrefix>-<group>-head` / `-<group>-<project>`. */
export function renderProjectGroupListPreview(groupsOrItems?: any, idPrefix?: string) {
  const estimated = idPrefix === 'investmentProjectPlans';
  const groups = ensureProjectGroups(groupsOrItems);

  const validGroups = groups.filter(g => {
    const hasHead = Boolean(g.headName?.trim());
    const hasValidProjects = (g.projects || []).some(
      p => p && (p.projectName?.trim() || p.location?.trim() || p.scope?.trim() || p.startYear),
    );
    return hasHead || hasValidProjects;
  });

  if (!validGroups.length) return null;

  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '6px'}}>
      {validGroups.map((g, gIdx) => {
        const letter = String.fromCharCode(65 + gIdx);
        const validProjects = (g.projects || []).filter(
          p => p && (p.projectName?.trim() || p.location?.trim() || p.scope?.trim() || p.startYear),
        );
        const showHeadName = Boolean(g.headName?.trim());
        const headLabel = g.headName?.trim() || '';

        return (
          <div key={g.id || gIdx} id={idPrefix ? `preana-preview-cell-${idPrefix}-${gIdx}` : undefined} style={{display: 'flex', flexDirection: 'column', gap: '2px'}}>
            {showHeadName && (
              <div id={idPrefix ? `preana-preview-cell-${idPrefix}-${gIdx}-head` : undefined} style={{fontWeight: 700, fontSize: 'inherit', color: '#0f172a', lineHeight: 1.4}}>
                {letter}. {headLabel}
              </div>
            )}
            <div
              style={{
                paddingLeft: showHeadName ? '12px' : '0',
                display: 'flex',
                flexDirection: 'column',
                gap: '2px',
              }}
            >
              {validProjects.map((p, pIdx) => {
                const parts = [p.projectName, p.location, p.scope, projectStartText(p, estimated)].filter(Boolean);
                return (
                  <div key={p.id || pIdx} id={idPrefix ? `preana-preview-cell-${idPrefix}-${gIdx}-${pIdx}` : undefined} style={{lineHeight: 1.4, fontSize: 'inherit'}}>
                    {validProjects.length > 1 ? `${pIdx + 1}. ` : ''}
                    {parts.join(' - ')}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function renderInvestmentPlanPreview(d: PreAnalysisData) {
  const selected = d.investmentPlanSelected || [];
  const remarksMap = d.investmentPlanRemarks || {};
  const options = currentMasterData().preanInvestmentPlanOptions || [];
  if (selected.length === 0) {
    if (d.investmentPlan && typeof d.investmentPlan === 'string' && d.investmentPlan.trim()) {
      return renderRichHtml(d.investmentPlan);
    }
    return null;
  }
  return (
    <div style={{display: 'flex', flexDirection: 'column', gap: '3px'}}>
      {selected.map(optCode => {
        const rem = remarksMap[optCode] || '';
        return (
          <div key={optCode} id={`preana-preview-cell-investmentPlan-${selected.indexOf(optCode)}`} style={{lineHeight: 1.4}}>
            <span style={{fontWeight: 600}}>{options.find(o => o.value === optCode)?.name || optCode}</span>
            {rem ? ' - ' + rem : ''}
          </div>
        );
      })}
    </div>
  );
}
