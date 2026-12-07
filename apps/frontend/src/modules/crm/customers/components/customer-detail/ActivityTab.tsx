import {Check, Plus, Upload, X} from 'lucide-react';

/** The Activity tab of the customer page: the activity of all applications, grouped by day. */
export function ActivityTab({groupedActivities}: {groupedActivities: {dateKey: string; items: {id: any; kind: string; title: string; subtitle?: string; timeStr: string}[]}[]}) {
  return (
      <div className="cdv-card cdv-activity-card">
        <h3 className="cdv-card-title" style={{marginBottom: 18}}>
          Activity
        </h3>

        {groupedActivities.length > 0 ? (
          <div className="cdv-activity-groups">
            {groupedActivities.map((grp, gIdx) => (
              <div key={grp.dateKey} className="cdv-activity-group">
                <div className="cdv-activity-date-head">{grp.dateKey}</div>
                <div className="cdv-activity-items">
                  {grp.items.map((item, idx) => {
                    const isVeryLast =
                      gIdx === groupedActivities.length - 1 && idx === grp.items.length - 1;
                    return (
                      <div key={item.id} className="cdv-activity-row">
                        <div className="cdv-activity-rail">
                          <span className={`cdv-act-icon ${item.kind}`}>
                            {item.kind === 'approved' ? (
                              <Check size={12} strokeWidth={3} />
                            ) : item.kind === 'rejected' ? (
                              <X size={12} strokeWidth={2.8} />
                            ) : item.kind === 'upload' ? (
                              <Upload size={11} strokeWidth={2.2} />
                            ) : (
                              <Plus size={12} strokeWidth={2.5} />
                            )}
                          </span>
                          {!isVeryLast && <span className="cdv-act-line" />}
                        </div>

                        <div className="cdv-activity-body">
                          <div className="cdv-activity-main">
                            <div className="cdv-activity-title">{item.title}</div>
                            {item.subtitle && <div className="cdv-activity-sub">{item.subtitle}</div>}
                          </div>
                          <span className="cdv-activity-time">{item.timeStr}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="cdv-empty-inline">No activity recorded for this customer yet.</div>
        )}
      </div>
  );
}
