/** Head-project groups for current projects, history and investment plans. */
import type {PreAnalysisProjectGroup} from '@/modules/crm/preanalysis/lib/types';

export function ensureProjectGroups(list: any): PreAnalysisProjectGroup[] {
  if (!list || !Array.isArray(list) || list.length === 0) {
    return [{headName: '', projects: [{projectName: '', location: '', scope: ''}]}];
  }

  // Check if elements are already groups (has 'projects' or 'headName')
  if (list[0] && ('projects' in list[0] || 'headName' in list[0])) {
    return list.map((g: any, i: number) => ({
      id: g.id || `group-${i}`,
      headName: g.headName || '',
      projects:
        Array.isArray(g.projects) && g.projects.length > 0
          ? g.projects.map((p: any) => ({
              id: p.id,
              projectName: p.projectName || '',
              location: p.location || '',
              scope: p.scope || '',
              startMonth: p.startMonth || '',
              startYear: p.startYear || '',
            }))
          : [{projectName: '', location: '', scope: ''}],
    }));
  }

  // Flat array of PreAnalysisProjectItem -> wrap into Head Group A
  return [
    {
      headName: '',
      projects: list.map((p: any) => ({
        id: p.id,
        projectName: p.projectName || '',
        location: p.location || '',
        scope: p.scope || '',
        startMonth: p.startMonth || '',
        startYear: p.startYear || '',
      })),
    },
  ];
}
