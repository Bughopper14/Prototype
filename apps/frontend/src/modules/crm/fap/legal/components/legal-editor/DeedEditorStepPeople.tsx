import {FORM_SECTION} from '@liugong/shared';
/** Step 2 (list view) of DeedEditorModal: inline Name / Role / Shares table, + Add person, and 100% shares bar. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {TextInput} from '@/shared/ui/TextInput';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {MasterSelect} from '@/shared/master-data';
import {Plus, Trash2} from 'lucide-react';
import {formatPercent} from '@/shared/lib/format';
import {cleanTextInput, stakeholderNameError, toTitleCase} from '@liugong/shared';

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
  const isComplete = people.length > 0 && Math.abs(totalShares - 100) < 0.01;
  const isExceeded = totalShares > 100.005;
  const missingShares = Math.max(0, Math.round((100 - totalShares) * 100) / 100);
  const extraShares = Math.max(0, Math.round((totalShares - 100) * 100) / 100);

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
                    <FieldRuleNote
                      key={`rule-fn-${i}`}
                      sectionCode={FORM_SECTION.STAKEHOLDERS}
                      fieldKey="firstName"
                      value={row.firstName || ''}
                    />
                    <FieldRuleNote
                      key={`rule-mn-${i}`}
                      sectionCode={FORM_SECTION.STAKEHOLDERS}
                      fieldKey="middleName"
                      value={row.middleName || ''}
                    />
                    <FieldRuleNote
                      key={`rule-ln-${i}`}
                      sectionCode={FORM_SECTION.STAKEHOLDERS}
                      fieldKey="lastName"
                      value={row.lastName || ''}
                    />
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
                        disabled={editorLocked}
                        value={
                          row.sharePercentage === '' || row.sharePercentage === undefined
                            ? ''
                            : row.sharePercentage
                        }
                        // the typed text is kept ("12." while typing 12.5); every reader takes it with Number/parseFloat, above 100 becomes 100
                        onValueChange={v =>
                          updatePerson(i, {sharePercentage: v === '' ? 0 : Number(v) > 100 ? 100 : v})
                        }
                      />
                      <FieldRuleNote
                        key={`rule-${i}`}
                        sectionCode={FORM_SECTION.STAKEHOLDERS}
                        fieldKey="sharePercentage"
                        value={
                          row.sharePercentage === '' || row.sharePercentage === undefined
                            ? ''
                            : row.sharePercentage
                        }
                      />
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
              ? 'Add at least one shareholder. Shares must add up to 100% before you can save.'
              : isComplete
                ? 'Adds up to 100%. Ready to save.'
                : isExceeded
                  ? `Exceeds by ${formatPercent(extraShares)}%. Shares must add up to 100% before you can save.`
                  : `${formatPercent(missingShares)}% is missing. Shares must add up to 100% before you can save.`}
          </span>
        </div>
        <div className="deed-shares-bar-track">
          <div
            className="deed-shares-bar-fill"
            style={{width: `${Math.min(100, Math.max(0, totalShares))}%`}}
          />
        </div>
      </div>

      <p className="deed-people-hint">
        ID numbers, KTP files and signing rights can be added with &quot;More&quot;, now or later.
      </p>
    </div>
  );
}
