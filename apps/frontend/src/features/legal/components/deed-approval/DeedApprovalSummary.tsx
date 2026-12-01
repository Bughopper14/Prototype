/** Key facts of a deed: Deed date, Ministerial decree (SK), and SK date. */
import {date} from '@/shared/lib/format';
import type {useMasterData} from '@/shared/master-data';

export function DeedApprovalSummary({deed}: {deed: any; master?: ReturnType<typeof useMasterData>}) {
  return (
    <dl className="deed-approval-summary deed-drawer-meta-grid">
      <div>
        <dt>Deed date</dt>
        <dd>{date(deed.deedDate)}</dd>
      </div>
      <div>
        <dt>Ministerial decree (SK)</dt>
        <dd>{deed.ministerialDecreeNumber || '—'}</dd>
      </div>
      <div>
        <dt>SK date</dt>
        <dd>{date(deed.ministerialDecreeDate)}</dd>
      </div>
    </dl>
  );
}
