/** Current projects, history projects and investment project plans, grouped by head project. */
import {ProjectGroupListEditor} from '@/modules/crm/preanalysis/components/form/project-info/ProjectGroupListEditor';
import {ensureProjectGroups} from '@/modules/crm/preanalysis/lib/projects';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';

export function ProjectGroupLists() {
  const {data, updateField, scrollToPreviewElement} = usePreAnalysisContext();
  return (
    <>
      {/* CURRENT PROJECT */}
      <ProjectGroupListEditor
        title="Current Project"
        dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.CURRENT-PROJECTS"
        subtitle="Currently active ongoing projects"
        groups={ensureProjectGroups(data.currentProjects)}
        onChange={newGroups => updateField('currentProjects', newGroups)}
        onFocus={() => scrollToPreviewElement('preana-preview-cell-currentProjects')}
      />

      {/* HISTORY PROJECT */}
      <ProjectGroupListEditor
        title="History Project"
        dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.HISTORY-PROJECTS"
        subtitle="Historical completed projects"
        groups={ensureProjectGroups(data.historyProjects)}
        onChange={newGroups => updateField('historyProjects', newGroups)}
        onFocus={() => scrollToPreviewElement('preana-preview-cell-historyProjects')}
      />

      {/* INVESTMENT PROJECT PLAN */}
      <ProjectGroupListEditor
        title="Investment Project Plan"
        dataField="PRE-ANALYSIS-FORM.PROJECT-INFORMATION.INVESTMENT-PROJECT-PLANS"
        subtitle="Future project pipeline & investment plans"
        groups={ensureProjectGroups(data.investmentProjectPlans)}
        onChange={newGroups => updateField('investmentProjectPlans', newGroups)}
        onFocus={() => scrollToPreviewElement('preana-preview-cell-investmentProjectPlans')}
      />
    </>
  );
}
