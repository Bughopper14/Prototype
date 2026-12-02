/** The levels of a master approval grouped: the same level number is approved at the same time, the next number starts after it. (Used by Master approval.) */
import {approverLabel, type MasterApproval} from './api';

export function levelsOf(approval: MasterApproval) {
  const out: {levelNo: number; authorities: string[]}[] = [];
  for (const l of [...approval.levels].sort((a, b) => a.levelNo - b.levelNo || approverLabel(a).localeCompare(approverLabel(b)))) {
    const last = out[out.length - 1];
    if (last && last.levelNo === l.levelNo) last.authorities.push(approverLabel(l));
    else out.push({levelNo: l.levelNo, authorities: [approverLabel(l)]});
  }
  return out;
}
