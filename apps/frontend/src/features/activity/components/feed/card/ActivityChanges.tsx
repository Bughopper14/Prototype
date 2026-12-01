/**
 * The field changes of an activity (section, sub section, column, old and new value), what an identity document scan
 * read, or the system data beside the scan of a document comparison.
 * Closed until the user opens it, so a long list does not stretch the feed.
 */
import {Fragment, useState} from 'react';
import {ChevronDown, ChevronRight} from 'lucide-react';
import {ScanComparisonTable} from '@/features/activity/components/feed/card/ScanComparisonTable';
import {resolveSubSectionName} from '@/features/activity/lib/sub-section';
import {type SystemActivity} from '@/features/activity/lib/types';

export function ActivityChanges({item}: {item: SystemActivity}) {
  const [open, setOpen] = useState(false);
  // what an identity document scan read: values only, no old and new
  const isScan = !!item.changes?.every(ch => ch.section === 'OCR');
  // any other scan entry is a document comparison (the signed FAP)
  const isComparison = !isScan && item.actionType === 'OCR_SCAN';
  const title = isScan
    ? 'Hasil Bacaan OCR'
    : isComparison
      ? 'Data Sistem vs Hasil Scan'
      : 'Rincian Perubahan Kolom';
  const Chevron = open ? ChevronDown : ChevronRight;
  return (
    <>
      {item.changes && item.changes.length > 0 && (
        <div
          style={{
            margin: '10px 0 14px',
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 10,
            padding: '12px 14px',
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            boxShadow: 'inset 0 1px 2px rgba(0,0,0,0.02)',
          }}
        >
          <button
            type="button"
            onClick={() => setOpen(v => !v)}
            aria-expanded={open}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              width: '100%',
              padding: 0,
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              textAlign: 'left',
              font: 'inherit',
            }}
          >
            <span style={{display: 'flex', alignItems: 'center', gap: 6}}>
              <Chevron size={16} color="#002c5f" />
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: '#002c5f',
                  textTransform: 'uppercase',
                  letterSpacing: 0.5,
                }}
              >
                {title} ({item.changes.length})
              </span>
            </span>
            <span style={{fontSize: 11, color: '#64748b', fontWeight: 700}}>
              Bagian:{' '}
              <span style={{color: '#0369a1'}}>
                {isScan || isComparison ? item.section : item.changes[0]?.section || item.section}
              </span>
            </span>
          </button>

          {open && isScan && (
            <dl
              style={{
                margin: 0,
                padding: '8px 12px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: 8,
                display: 'grid',
                gridTemplateColumns: 'minmax(110px, max-content) 1fr',
                gap: '6px 16px',
                fontSize: 12,
              }}
            >
              {item.changes.map((ch, cIdx) => (
                <Fragment key={cIdx}>
                  <dt style={{color: '#64748b', fontWeight: 700}}>{ch.label}</dt>
                  <dd style={{margin: 0, color: '#0f172a', overflowWrap: 'anywhere'}}>{ch.newValue}</dd>
                </Fragment>
              ))}
            </dl>
          )}

          {open && isComparison && <ScanComparisonTable changes={item.changes} />}

          {open && !isScan && !isComparison && (
            <div style={{display: 'flex', flexDirection: 'column', gap: 8}}>
              {item.changes.map((ch, cIdx) => {
                const effectiveSubSection =
                  ch.subSection || resolveSubSectionName(ch.field || ch.label, ch.section || item.section);
                const effectiveSection = ch.section || item.section;
                return (
                  <div
                    key={cIdx}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderRadius: 8,
                      padding: '9px 12px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                      boxShadow: '0 1px 2px rgba(0,0,0,0.03)',
                    }}
                  >
                    {/* Breadcrumb row: Bagian > Sub Section > Kolom */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                        flexWrap: 'wrap',
                        fontSize: 12,
                      }}
                    >
                      <span
                        style={{
                          background: '#e0f2fe',
                          color: '#0369a1',
                          padding: '2px 8px',
                          borderRadius: 5,
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                      >
                        Bagian: {effectiveSection}
                      </span>
                      <span style={{color: '#94a3b8', fontSize: 12}}>›</span>
                      <span
                        style={{
                          background: '#f1f5f9',
                          color: '#334155',
                          padding: '2px 8px',
                          borderRadius: 5,
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                      >
                        Sub Section: {effectiveSubSection}
                      </span>
                      <span style={{color: '#94a3b8', fontSize: 12}}>›</span>
                      <span style={{fontWeight: 700, color: '#0f172a', fontSize: 12}}>
                        Kolom: <span style={{color: '#002c5f'}}>{ch.label}</span>
                      </span>
                    </div>

                    {/* Values diff row: dari [oldValue] menjadi [newValue] */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        flexWrap: 'wrap',
                        fontSize: 12,
                        paddingLeft: 4,
                      }}
                    >
                      <span style={{color: '#64748b', fontWeight: 700, fontSize: 11}}>Perubahan:</span>
                      {ch.oldValue ? (
                        <>
                          <span style={{fontSize: 11, color: '#64748b'}}>dari</span>
                          <span
                            style={{
                              color: '#991b1b',
                              background: '#fee2e2',
                              padding: '2px 8px',
                              borderRadius: 4,
                              textDecoration: 'line-through',
                              fontSize: 12,
                              fontFamily: 'monospace',
                            }}
                            title="Nilai sebelumnya"
                          >
                            {ch.oldValue}
                          </span>
                          <span style={{color: '#0284c7', fontWeight: 700, fontSize: 13}}>➔</span>
                          <span style={{fontSize: 11, color: '#64748b'}}>menjadi</span>
                        </>
                      ) : null}
                      <span
                        style={{
                          color: '#166534',
                          background: '#dcfce7',
                          padding: '2px 8px',
                          borderRadius: 4,
                          fontWeight: 700,
                          fontSize: 12,
                          fontFamily: 'monospace',
                        }}
                        title="Nilai baru"
                      >
                        {ch.newValue}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}
