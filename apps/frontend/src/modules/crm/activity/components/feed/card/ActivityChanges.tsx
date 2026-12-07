/**
 * What an activity changed: each field with its value before and after, what an identity document scan read, or the system data beside the
 * scan of a document comparison. Closed until the user opens it, so a long list does not stretch the table.
 */
import {useState} from 'react';
import {ChevronDown, ChevronRight} from 'lucide-react';
import {ScanComparisonTable} from '@/modules/crm/activity/components/feed/card/ScanComparisonTable';
import {resolveSubSectionName} from '@/modules/crm/activity/lib/sub-section';
import {type SystemActivity} from '@/modules/crm/activity/lib/types';

export function ActivityChanges({item}: {item: SystemActivity}) {
  const [open, setOpen] = useState(false);
  const changes = item.changes || [];
  if (!changes.length) return null;
  // what an identity document scan read: values only, no before and after
  const isScan = changes.every(ch => ch.section === 'OCR');
  // any other scan entry is a document comparison (the signed FAP)
  const isComparison = !isScan && item.actionType === 'OCR_SCAN';
  const title = isScan ? 'Read by OCR' : isComparison ? 'System data and scan' : 'Fields changed';
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <div className="af-changes">
      <button type="button" className="af-changes-toggle" onClick={() => setOpen(v => !v)} aria-expanded={open}>
        <Chevron size={13} /> {title} ({changes.length})
      </button>
      {open && (
        <div className="af-changes-body">
          {isComparison ? (
            <ScanComparisonTable changes={changes} />
          ) : (
            <table className="af-diff">
              <thead>
                <tr>
                  <th>Field</th>
                  {!isScan && <th>Before</th>}
                  <th>{isScan ? 'Value' : 'After'}</th>
                </tr>
              </thead>
              <tbody>
                {changes.map((ch, i) => (
                  <tr key={i}>
                    <td>
                      {ch.label}
                      {!isScan && (
                        <small>
                          {ch.section || item.section} / {ch.subSection || resolveSubSectionName(ch.field || ch.label, ch.section || item.section)}
                        </small>
                      )}
                    </td>
                    {!isScan && <td className={ch.oldValue ? 'af-before' : ''}>{ch.oldValue || '-'}</td>}
                    <td className={isScan ? '' : 'af-after'}>{ch.newValue || '-'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}
    </div>
  );
}
