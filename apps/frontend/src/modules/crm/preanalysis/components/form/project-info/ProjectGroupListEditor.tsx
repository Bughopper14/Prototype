/** Editor of projects grouped by head project (current, history and investment plans). */
import {keyOfDataField} from '@/shared/lib/data-field';
import React from 'react';
import {ProjectGroupCard} from '@/modules/crm/preanalysis/components/form/project-info/ProjectGroupCard';
import type {PreAnalysisProjectGroup, PreAnalysisProjectItem} from '@/modules/crm/preanalysis/lib/types';
import {usePreAnalysisContext} from '@/modules/crm/preanalysis/components/PreAnalysisContext';
import {AddEntryButton} from '@/shared/ui/EntryControls';

export const ProjectGroupListEditor: React.FC<{
  title: string;
  subtitle?: string;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  groups: PreAnalysisProjectGroup[];
  onChange: (groups: PreAnalysisProjectGroup[]) => void;
  onFocus?: () => void;
}> = ({title, subtitle, dataField, groups, onChange, onFocus}) => {
  const {reqMark} = usePreAnalysisContext();
  const currentGroups =
    groups && groups.length > 0
      ? groups
      : [{headName: '', projects: [{projectName: '', location: '', scope: ''}]}];

  const handleUpdateHeadName = (gIdx: number, val: string) => {
    const updated = [...currentGroups];
    updated[gIdx] = {...updated[gIdx], headName: val};
    onChange(updated);
  };

  const handleUpdateProject = (gIdx: number, pIdx: number, patch: Partial<PreAnalysisProjectItem>) => {
    const updated = [...currentGroups];
    const projects = [...(updated[gIdx].projects || [])];
    projects[pIdx] = {...projects[pIdx], ...patch};
    updated[gIdx] = {...updated[gIdx], projects};
    onChange(updated);
  };

  const handleAddProject = (gIdx: number) => {
    const updated = [...currentGroups];
    const projects = [...(updated[gIdx].projects || []), {projectName: '', location: '', scope: ''}];
    updated[gIdx] = {...updated[gIdx], projects};
    onChange(updated);
  };

  const handleRemoveProject = (gIdx: number, pIdx: number) => {
    const updated = [...currentGroups];
    const projects = (updated[gIdx].projects || []).filter((_, i) => i !== pIdx);
    updated[gIdx] = {
      ...updated[gIdx],
      projects: projects.length > 0 ? projects : [{projectName: '', location: '', scope: ''}],
    };
    onChange(updated);
  };

  const handleAddGroup = () => {
    onChange([...currentGroups, {headName: '', projects: [{projectName: '', location: '', scope: ''}]}]);
  };

  const handleRemoveGroup = (gIdx: number) => {
    if (currentGroups.length <= 1) {
      onChange([{headName: '', projects: [{projectName: '', location: '', scope: ''}]}]);
    } else {
      onChange(currentGroups.filter((_, i) => i !== gIdx));
    }
  };

  return (
    <div
      id={dataField ? `preana-form-${keyOfDataField(dataField)}` : undefined}
      data-field={dataField}
      tabIndex={-1}
      className="preana-project-list-editor"
      style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: '8px',
        padding: '14px',
        display: 'flex',
        flexDirection: 'column',
        gap: '12px',
        transition: 'all 0.25s ease',
      }}
    >
      {/* CARD TOP HEADER: Title, Badge, and Add Head Project button next to Project Type Title */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '8px',
        }}
      >
        <div style={{display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap'}}>
          <span style={{fontSize: '0.85rem', fontWeight: 700, color: '#1e3a8a'}}>
            {title}
            {dataField && reqMark(dataField)}
          </span>
          <span
            style={{
              fontSize: '0.68rem',
              fontWeight: 700,
              color: '#475569',
              background: '#e2e8f0',
              padding: '2px 8px',
              borderRadius: '10px',
            }}
          >
            {currentGroups.length} Head Project{currentGroups.length > 1 ? 's' : ''}
          </span>
          <AddEntryButton
            variant="solid"
            label="Add Head Project"
            onClick={handleAddGroup}
            title="Add a new Head Project group"
          />
        </div>
      </div>
      {subtitle && <p style={{margin: '-6px 0 0', fontSize: '0.7rem', color: '#64748b'}}>{subtitle}</p>}

      <div style={{display: 'flex', flexDirection: 'column', gap: '14px'}}>
        {currentGroups.map((group, gIdx) => (
          <ProjectGroupCard
            key={group.id || gIdx}
            group={group}
            gIdx={gIdx}
            dataField={dataField}
            handleAddProject={handleAddProject}
            currentGroups={currentGroups}
            handleRemoveGroup={handleRemoveGroup}
            handleUpdateHeadName={handleUpdateHeadName}
            onFocus={onFocus}
            handleRemoveProject={handleRemoveProject}
            handleUpdateProject={handleUpdateProject}
          />
        ))}
      </div>
    </div>
  );
};
