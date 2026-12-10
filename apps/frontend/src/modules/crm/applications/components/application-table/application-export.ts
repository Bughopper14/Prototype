import * as XLSX from 'xlsx';
import type {useMasterData} from '@/shared/master-data';
import {safeSheetRows} from '@/shared/lib/spreadsheet';
import type {StageItem} from './stage-model';
import {formatDisplayDate, resolveBranchName} from './table-helpers';

const STAGE_STATUS_EXPORT_LABEL: Record<string, string> = {
  APPROVED: 'Approved',
  WAITING_APPROVAL: 'In approval',
  NEEDS_CHANGES: 'Rejected',
  IN_PROGRESS: 'In progress',
  NOT_STARTED: 'Not started',
};

export function exportApplicationsToExcel(master: ReturnType<typeof useMasterData>, targetRows: any[], filename: string) {
  if (!targetRows.length) return;
  const data = targetRows.map(r => {
    const stages: StageItem[] = Array.isArray(r.stages) ? r.stages : [];
    const stageLabel = (code: string, fallbackName: string) => {
      const found = stages.find(
        s => s.code === code || s.name.toLowerCase() === fallbackName.toLowerCase(),
      );
      return found ? STAGE_STATUS_EXPORT_LABEL[found.status] || found.status : 'Not started';
    };
    return {
      Application: r.application_number || r.fap_number || '',
      Company: r.company_name || '',
      Branch: resolveBranchName(master, r.branch_code) || '',
      'PIC Marketing': r.mkt_pic_name || (r.mkt_pic_id ? `User #${r.mkt_pic_id}` : ''),
      'Amount (IDR)': Number(r.financing_value || 0),
      FAP: stageLabel('FAP-STAGE', 'FAP'),
      'Pre-analysis': stageLabel('PRE-ANALYSIS', 'Pre-analysis'),
      ICLF: stageLabel('ICLF', 'ICLF'),
      Applied: formatDisplayDate(r.created_at || r.application_date),
      Updated: formatDisplayDate(r.updated_at || r.created_at || r.application_date),
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(safeSheetRows(data));
  worksheet['!cols'] = [
    {wch: 18},
    {wch: 36},
    {wch: 10},
    {wch: 22},
    {wch: 18},
    {wch: 20},
    {wch: 20},
    {wch: 20},
    {wch: 14},
    {wch: 14},
  ];
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Applications');
  XLSX.writeFile(workbook, filename);
}
