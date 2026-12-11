/** Step 2 (list view) of DeedEditorModal: inline Name / Role / Shares table, + Add person, and 100% shares bar. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {TextInput} from '@/shared/ui/TextInput';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {MasterSelect, useTotalLimits} from '@/shared/master-data';
import {Plus, Trash2} from 'lucide-react';
import {formatPercent} from '@/shared/lib/format';
import {SHARE_FIELD, cleanTextInput, stakeholderNameError, toTitleCase} from '@liugong/shared';

function displayNameOf(r: any) {
  if (r?.name && String(r.name).trim()) return String(r.name);
  return [r?.firstName, r?.middleName, r?.lastName].filter(Boolean).join(' ');
}

function splitNameParts(raw: string) {
  const parts = raw.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    middleName: parts.length > 2 ? parts.slice(1, -1).join(' ') : '',
    lastName: parts.length > 1 ? parts[parts.length - 1] : '',
  };
}

export function DeedEditorStepPeople({onOpenMore}: {onOpenMore: (index: number) => void}) {
  const {editing, setEditing, editorLocked, safeUUID, activeAmendmentDeed, primaryEstablishmentDeed} =
    useLegalEditorContext();
  // what the shares may and must add up to comes from the rules on Share percentage (Master Data > Business Rules)
  const {max: maxTotal, exact: exactTotal} = useTotalLimits(SHARE_FIELD);
  if (!editing) return null;

  const people: any[] = Array.isArray(editing.stakeholders) ? editing.stakeholders : [];
  const copiedFromNumber =
    editing.type === 'amendment'
      ? String(
          editing.copiedFromDeedNumber ||
            (editing.isNew
              ? activeAmendmentDeed?.deedNumber || primaryEstablishmentDeed?.deedNumber || ''
              : ''),
        ).trim()
      : '';

  const updatePerson = (idx: number, patch: Record<string, any>) => {
    setEditing((prev: any) => {
      if (!prev) return prev;
      const list = Array.isArray(prev.stakeholders) ? prev.stakeholders : [];
      const nextList = list.map((row: any, i: number) => (i === idx ? {...row, ...patch} : row));
      return {...prev, stakeholders: nextList};
    });
  };

  const addPerson = () => {
    if (editorLocked) return;
    const blankRow = {
      id: safeUUID(),
      name: '',
      firstName: '',
      middleName: '',
      lastName: '',
      positions: '',
      sharePercentage: 0,
      stakeholderType: 'INDIVIDUAL',
      representativeType: 'SHAREHOLDER',
      citizenship: 'INDONESIAN',
      idType: 'KTP_NPWP',
    };
    setEditing((prev: any) =>
      prev
        ? {...prev, stakeholders: [...(Array.isArray(prev.stakeholders) ? prev.stakeholders : []), blankRow]}
        : prev,
    );
  };

  const removePerson = (idx: number) => {
    if (editorLocked) return;
    setEditing((prev: any) => {
      if (!prev) return prev;
      const list = Array.isArray(prev.stakeholders) ? prev.stakeholders : [];
      return {...prev, stakeholders: list.filter((_: any, i: number) => i !== idx)};
    });
  };

  const rawTotal = people.reduce((sum, r) => sum + (parseFloat(String(r.sharePercentage || 0)) || 0), 0);
  const totalShares = Math.round(rawTotal * 100) / 100;
  const isExceeded = maxTotal !== null && totalShares > maxTotal + 0.005;
  const isComplete = people.length > 0 && !isExceeded && (exactTotal === null || Math.abs(totalShares - exactTotal) < 0.01);
  const missingShares = exactTotal === null ? 0 : Math.max(0, Math.round((exactTotal - totalShares) * 100) / 100);
  const extraShares = maxTotal === null ? 0 : Math.max(0, Math.round((totalShares - maxTotal) * 100) / 100);
  const mustTotal = exactTotal === null ? '' : ` Shares must add up to ${formatPercent(exactTotal)}% before you can save.`;

  return (
    <div className="deed-editor-step">
      {copiedFromNumber && (
        <div className="deed-info-callout" role="note">
          <strong>Copied from the current deed (No. {copiedFromNumber})</strong>
          <span>Change only what this amendment changes.</span>
        </div>
      )}
      <div className="deed-people-title">Who owns and manages the company in this deed?</div>

      <div className="deed-people-table-wrap">
        <div className="deed-people-head">
          <span>NAME</span>
          <span>ROLE</span>
          <span>SHARES</span>
          <span aria-label="Actions" />
        </div>
        {people.length === 0 ? (
          <div className="deed-people-empty">
            No people added yet. Click below to add owners or directors.
          </div>
        ) : (
          <div className="deed-people-rows">
            {people.map((row, i) => {
              const nameVal = displayNameOf(row);
              const nameErr = stakeholderNameError(row);
              return (
                <div className="deed-people-row" key={row.id || i}>
                  <div>
                    <TextInput
                      kind="PERSON_NAME"
                      name={`personName-${row.id || i}`}
                      aria-label="Full name"
                      placeholder="Full name"
                      disabled={editorLocked}
                      value={nameVal}
                      onValueChange={v => {
                        const typed = toTitleCase(v);
                        updatePerson(i, {name: typed, ...splitNameParts(typed)});
                      }}
                      onBlur={() => {
                        const formatted = toTitleCase(cleanTextInput('PERSON_NAME', nameVal));
                        if (formatted !== nameVal)
                          updatePerson(i, {name: formatted, ...splitNameParts(formatted)});
                      }}
                    />
                    {nameErr && (
                      <small className="input-validation-error" role="alert">
                        {nameErr}
                      </small>
                    )}
                    <FieldRuleNote code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.FIRST-NAME" value={row.firstName || ''} />
                    <FieldRuleNote code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.MIDDLE-NAME" value={row.middleName || ''} />
                    <FieldRuleNote code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.LAST-NAME" value={row.lastName || ''} />
                  </div>
                  <div className="deed-people-role-cell">
                    <MasterSelect
                      fieldKey="positions"
                      value={String(row.positions || '')}
                      record={row}
                      disabled={editorLocked}
                      onChange={val => updatePerson(i, {positions: val})}
                    />
                  </div>
                  <div
                    className={`deed-share-input-wrap${!isComplete && !isExceeded && people.length > 1 ? ' is-warn' : isExceeded ? ' is-over' : ''}`}
                  >
                    <>
                      <NumberInput
                        fieldKey="sharePercentage"
                        name={`sharePercentage-${row.id || i}`}
                        aria-label="Percentage share"
                        disabled={editorLocked}
                        value={
                          row.sharePercentage === '' || row.sharePercentage === undefined
                            ? ''
                            : row.sharePercentage
                        }
                        // the typed text is kept ("12." while typing 12.5); every reader takes it with Number/parseFloat
                        onValueChange={v =>
                          updatePerson(i, {sharePercentage: v === '' ? 0 : v})
                        }
                      />
                      <FieldRuleNote code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE" value={
                          row.sharePercentage === '' || row.sharePercentage === undefined
                            ? ''
                            : row.sharePercentage
                        } />
                    </>
                    <span>%</span>
                  </div>
                  <div className="deed-people-row-actions">
                    <button type="button" className="deed-more-link" onClick={() => onOpenMore(i)}>
                      More
                    </button>
                    {!editorLocked && people.length > 1 && (
                      <button
                        type="button"
                        className="icon-button small"
                        aria-label={`Remove ${nameVal || 'person'}`}
                        onClick={() => removePerson(i)}
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!editorLocked && (
        <button type="button" className="deed-add-person-btn" onClick={addPerson}>
          <Plus size={14} />
          Add person or company
        </button>
      )}

      <div className={`deed-shares-banner ${isExceeded ? 'is-over' : isComplete ? 'is-ok' : 'is-warn'}`}>
        <div className="deed-shares-banner-text">
          <strong>Total shares: {formatPercent(totalShares)}%</strong>
          <span>
            {people.length === 0
              ? `Add at least one shareholder.${mustTotal}`
              : isComplete
                ? exactTotal === null ? 'Ready to save.' : `Adds up to ${formatPercent(exactTotal)}%. Ready to save.`
                : isExceeded
                  ? `Exceeds by ${formatPercent(extraShares)}%.${mustTotal}`
                  : `${formatPercent(missingShares)}% is missing.${mustTotal}`}
          </span>
        </div>
        <div className="deed-shares-bar-track">
          <div
            className="deed-shares-bar-fill"
            style={{width: `${Math.min(100, Math.max(0, exactTotal ? (totalShares / exactTotal) * 100 : totalShares))}%`}}
          />
        </div>
      </div>

      <p className="deed-people-hint">
        ID numbers, KTP files and signing rights can be added with &quot;More&quot;, now or later.
      </p>
    </div>
  );
}
