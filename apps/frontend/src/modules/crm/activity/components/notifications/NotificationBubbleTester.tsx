/** Interactive playground on Notifications page to compare and test the 4 notification bubble designs. */
import {
  BUBBLE_SAMPLE_PRESETS,
  BUBBLE_VARIANTS,
  buildSampleBubbleItem,
} from '@/modules/crm/activity/components/notifications/bubble-config';
import {useCrm} from '@/modules/crm/shell/components/CrmProvider';
import {Sparkles} from 'lucide-react';
import './NotificationBubbleLayer.css';

export function NotificationBubbleTester() {
  const {
    user,
    rows,
    bubbleVariant,
    setBubbleVariant,
    bubblePosition,
    setBubblePosition,
    pushTestBubble,
  } = useCrm();

  const sampleApp = rows[0]
    ? {
        id: rows[0].id,
        applicationNumber: rows[0].applicationNumber,
        companyName: rows[0].companyName,
      }
    : null;

  return (
    <div className="notif-tester-card" role="region" aria-label="Notification bubble design tester">
      <div className="notif-tester-head">
        <div>
          <h3 className="notif-tester-title">Notification Bubble Design Preview</h3>
          <p className="notif-tester-desc">
            Choose a floating bubble style and corner, then click any sample to trigger it live.
          </p>
        </div>

        <div className="notif-tester-pos-group" role="group" aria-label="Bubble position">
          <button
            type="button"
            className={`notif-tester-pos-btn ${bubblePosition === 'top-right' ? 'is-active' : ''}`}
            onClick={() => setBubblePosition('top-right')}
          >
            Top right
          </button>
          <button
            type="button"
            className={`notif-tester-pos-btn ${bubblePosition === 'bottom-right' ? 'is-active' : ''}`}
            onClick={() => setBubblePosition('bottom-right')}
          >
            Bottom right
          </button>
        </div>
      </div>

      <div className="notif-tester-variants">
        {BUBBLE_VARIANTS.map(v => (
          <button
            key={v.id}
            type="button"
            className={`notif-tester-variant-btn ${bubbleVariant === v.id ? 'is-active' : ''}`}
            onClick={() => {
              setBubbleVariant(v.id);
              pushTestBubble(buildSampleBubbleItem(BUBBLE_SAMPLE_PRESETS[0], user?.portalUserId, sampleApp));
            }}
          >
            <div className="notif-tester-variant-name">{v.name}</div>
            <div className="notif-tester-variant-tag">{v.tagline}</div>
          </button>
        ))}
      </div>

      <div className="notif-tester-samples">
        <span className="notif-tester-samples-label">Test sample:</span>
        {BUBBLE_SAMPLE_PRESETS.map(preset => (
          <button
            key={preset.key}
            type="button"
            className="notif-tester-sample-btn"
            onClick={() =>
              pushTestBubble(buildSampleBubbleItem(preset, user?.portalUserId, sampleApp))
            }
          >
            <Sparkles size={13} />
            <span>{preset.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
