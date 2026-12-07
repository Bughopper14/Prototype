/** Key facts of a deed: Deed date, Ministerial decree (SK), SK date, What changed, and Notes. */
import {deedExpiry} from '@/modules/crm/fap/legal/lib/deed-expiry';
import {date} from '@/shared/lib/format';
import {safeHtml} from '@/shared/lib/sanitize-html';
import {SafeHtml} from '@/shared/ui/SafeHtml';
import type {useMasterData} from '@/shared/master-data';

export function DeedApprovalSummary({
  deed,
  master,
}: {
  deed: any;
  master?: ReturnType<typeof useMasterData>;
}) {
  const hasSk = Boolean(deed.ministerialDecreeNumber || deed.ministerialDecreeDate);
  const rawCats: string[] =
    Array.isArray(deed.remarkCategoryIds) && deed.remarkCategoryIds.length > 0
      ? deed.remarkCategoryIds
      : deed.remarkCategoryId
        ? [deed.remarkCategoryId]
        : [];
  const catNames = rawCats
    .map(id => master?.remarkCategoryId?.find(c => c.value === id || c.name === id)?.name || id)
    .filter(Boolean);
  const cleanNotesHtml = safeHtml(deed.remarks);

  return (
    <div className="deed-drawer-summary-stack">
      <dl className="deed-approval-summary deed-drawer-meta-grid">
        {deed.deedNumber && (
          <div>
            <dt>Deed number</dt>
            <dd>No. {deed.deedNumber}</dd>
          </div>
        )}
        <div>
          <dt>Deed date</dt>
          <dd>{date(deed.deedDate)}</dd>
        </div>
        {deedExpiry(deed).date && (
          <div>
            <dt>{deedExpiry(deed).expired ? 'Expired on' : 'Expiry date'}</dt>
            <dd className={deedExpiry(deed).expired ? 'deed-expiry-expired' : undefined}>{date(deedExpiry(deed).date)}</dd>
          </div>
        )}
        {hasSk && (
          <>
            <div>
              <dt>Ministerial decree (SK)</dt>
              <dd>{deed.ministerialDecreeNumber || '—'}</dd>
            </div>
            <div>
              <dt>SK date</dt>
              <dd>{date(deed.ministerialDecreeDate)}</dd>
            </div>
          </>
        )}
        {catNames.length > 0 && (
          <div className={!deed.deedNumber && !hasSk ? undefined : 'is-wide'}>
            <dt>{deed.type === 'amendment' ? 'What changed' : 'What this deed covers'}</dt>
            <dd>{catNames.join(', ')}</dd>
          </div>
        )}
      </dl>
      {cleanNotesHtml && (
        <div className="deed-drawer-notes-box">
          <span className="deed-drawer-notes-label">Notes</span>
          <SafeHtml className="deed-drawer-notes-body" html={cleanNotesHtml} />
        </div>
      )}
    </div>
  );
}
