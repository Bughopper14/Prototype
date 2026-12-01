/** Title bar of the activity section. */
import {Activity} from 'lucide-react';

export function ActivityHeader({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: 16,
        marginBottom: 20,
        borderBottom: '1px solid #e2e8f0',
        paddingBottom: 18,
      }}
    >
      <div style={{display: 'flex', alignItems: 'center', gap: 10}}>
        <div
          style={{
            width: 36,
            height: 36,
            borderRadius: 8,
            background: '#ecfdf5',
            color: '#059669',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Activity size={20} />
        </div>
        <div>
          <h2 style={{margin: 0, fontSize: 20, fontWeight: 700, color: '#0f172a'}}>{title}</h2>
          <p style={{margin: '2px 0 0', fontSize: 13, color: '#64748b'}}>{subtitle}</p>
        </div>
      </div>
    </div>
  );
}
