/** Industry segmentation, business role checkboxes (driven dynamically from Master Data paramKey) and legal/contact cells. */
import type {MasterCatalog, MasterItem} from '@liugong/shared';
import type {SheetValues} from '@/modules/crm/fap/lib/sheet/sheet-values';
import type {CellWriters} from '@/modules/crm/fap/lib/sheet/cell-writers';

function buildOptionPair(
  doc: Document,
  group: 'industrySegment' | 'businessRole',
  item: MasterItem | undefined,
  labelColSpan: number,
  isFirstRow: boolean,
  selectedCode: string,
  extraLabelClass: string,
): [HTMLTableCellElement, HTMLTableCellElement] {
  const chk = doc.createElement('td');
  const lbl = doc.createElement('td');
  lbl.colSpan = labelColSpan;

  if (!item || !item.paramKey) {
    chk.className = 'xl97';
    lbl.className = 'xl97';
    return [chk, lbl];
  }

  chk.className = 'xl118 fap-chk-val';
  chk.id = item.paramKey;
  if (!isFirstRow) chk.style.borderTop = 'none';
  chk.dataset.masterGroup = group;
  chk.dataset.masterCode = item.value;
  chk.textContent = selectedCode === item.value ? '✓' : '';

  lbl.className = extraLabelClass;
  lbl.id = item.paramKey.replace(/^fap-cell-/, 'fap-cell-lbl-');
  lbl.style.setProperty('padding-left', '10px', 'important');
  lbl.dataset.masterGroup = group;
  lbl.dataset.masterCode = item.value;
  lbl.textContent = item.name;

  return [chk, lbl];
}

function syncBusinessCheckboxes(doc: Document, d: SheetValues, master: MasterCatalog) {
  const hdrRow = doc.getElementById('fap-cell-hdr-segmentation')?.closest('tr');
  if (!hdrRow) return;

  doc.querySelectorAll('tr[data-dynamic-profile-row="1"]').forEach(tr => tr.remove());

  const segItems = (master.industrySegment || []).filter(x => x.active !== false && x.visible !== false && x.paramKey);
  const roleItems = (master.businessRole || []).filter(x => x.active !== false && x.visible !== false && x.paramKey);
  const segSelected = String(d.industrySegment || '');
  const roleSelected = String(d.businessRole || '');

  const baseRows: HTMLTableRowElement[] = [];
  for (let i = 0; i < 7; i++) {
    const row = doc.getElementById(`fap-cell-proj-${i}-owner`)?.closest('tr') as HTMLTableRowElement | null;
    if (row) baseRows.push(row);
  }
  if (!baseRows.length) return;

  const totalRows = Math.max(baseRows.length, segItems.length, roleItems.length);
  const anchorAfter = baseRows[baseRows.length - 1];

  const renderRowCells = (row: HTMLTableRowElement, insertBeforeNode: Node | null, rowIndex: number) => {
    const [segChk, segLbl] = buildOptionPair(
      doc,
      'industrySegment',
      segItems[rowIndex],
      3,
      rowIndex === 0,
      segSelected,
      'xl97',
    );
    const [roleChk, roleLbl] = buildOptionPair(
      doc,
      'businessRole',
      roleItems[rowIndex],
      2,
      rowIndex === 0,
      roleSelected,
      'xl116',
    );
    for (const node of [segChk, segLbl, roleChk, roleLbl]) {
      row.insertBefore(node, insertBeforeNode);
    }
  };

  for (let i = 0; i < baseRows.length; i++) {
    const row = baseRows[i];
    const marginTd = row.firstElementChild;
    const projOwnerTd = doc.getElementById(`fap-cell-proj-${i}-owner`);
    if (!marginTd || !projOwnerTd) continue;

    while (marginTd.nextElementSibling && marginTd.nextElementSibling !== projOwnerTd) {
      marginTd.nextElementSibling.remove();
    }
    renderRowCells(row, projOwnerTd, i);
  }

  // Overflow rows when Master Data holds more than 7 Segmentations or Main Business items
  for (let i = baseRows.length; i < totalRows; i++) {
    const tr = doc.createElement('tr');
    tr.setAttribute('height', '106');
    tr.style.height = '79.95pt';
    tr.dataset.dynamicProfileRow = '1';

    const marginTd = doc.createElement('td');
    marginTd.className = 'xl87';
    marginTd.setAttribute('height', '106');
    marginTd.style.height = '79.95pt';
    marginTd.textContent = '\u00a0';
    tr.appendChild(marginTd);

    const trailingCells: HTMLTableCellElement[] = [];
    for (const [colSpan, first] of [[3, true], [4, false], [3, false], [2, false]] as const) {
      const td = doc.createElement('td');
      td.className = 'xl105 fap-autofill-val';
      td.colSpan = colSpan;
      td.style.borderRight = '.5pt solid black';
      if (!first) td.style.borderLeft = 'none';
      td.textContent = '\u00a0';
      trailingCells.push(td);
    }
    const edgeTd = doc.createElement('td');
    edgeTd.className = 'xl72';
    edgeTd.textContent = '\u00a0';
    trailingCells.push(edgeTd);
    for (let k = 0; k < 3; k++) {
      const sp = doc.createElement('td');
      sp.className = 'xl70';
      trailingCells.push(sp);
    }
    for (const td of trailingCells) tr.appendChild(td);

    renderRowCells(tr, trailingCells[0], i);
    anchorAfter.parentNode?.insertBefore(tr, anchorAfter.nextSibling);
  }
}

export function applyCustomerProfile({
  doc,
  d,
  setText,
  master,
}: {
  doc: Document;
  d: SheetValues;
  setText: CellWriters['setText'];
  master: MasterCatalog;
}) {
  syncBusinessCheckboxes(doc, d, master);

  setText('fap-cell-picProvince', d.picProvince);

  setText('fap-cell-picPostalCode', d.picPostalCode);

  setText('fap-cell-establishmentActNo', d.establishmentActNo);

  setText('fap-cell-establishmentDate', d.establishmentDate);

  const hasExperience = Boolean(
    d.establishmentDate ||
      Number(d.experienceYears || 0) > 0 ||
      Number(d.experienceMonths || 0) > 0,
  );

  setText('fap-cell-experienceYears', hasExperience ? d.experienceYears : '');

  setText('fap-cell-experienceMonths', hasExperience ? d.experienceMonths : '');

  setText('fap-cell-latestDeedNo', d.latestDeedNo);

  setText('fap-cell-latestDeedDate', d.latestDeedDate);

  const deedRefNo = d.latestDeedNo || d.selectedDeedNo || '';

  const deedRefDate = d.latestDeedDate || '';

  const formattedDeedDate = deedRefDate.includes('-')
    ? deedRefDate.split('-').reverse().join('/')
    : deedRefDate;

  const deedRefText = `Berdasarkan Akta/ Based on Act No: ${deedRefNo || '.....'} Tanggal/Date: ${formattedDeedDate || '.....'}`;

  setText('fap-cell-shareholderDeedRef', deedRefText);

  setText('fap-cell-nib', d.nib);

  setText('fap-cell-npwp', d.npwp);

  setText('fap-cell-phoneFax', d.phoneFax);

  setText('fap-cell-website', d.website);

  setText('fap-cell-email', d.email);

  setText('fap-cell-repaymentSource', d.repaymentSource);
}
