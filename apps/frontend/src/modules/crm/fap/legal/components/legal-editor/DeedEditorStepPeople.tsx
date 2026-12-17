/** Step 2 (list view) of DeedEditorModal: inline Name / Role / Shares table, + Add person, and 100% shares bar. */
import {NumberInput} from '@/shared/ui/NumberInput';
import {FieldRuleNote} from '@/shared/ui/FieldRuleNote';
import {TextInput} from '@/shared/ui/TextInput';
import {useLegalEditorContext} from '@/modules/crm/fap/legal/components/legal-editor/LegalEditorContext';
import {MasterSelect, isFieldMandatory, rulesOf, useAttachedRules, useMandatoryRules, useMinRows, useTotalLimits} from '@/shared/master-data';
import {RequiredAsterisk, RequiredStar} from '@/shared/ui/RequiredStar';
import {Plus, Trash2} from 'lucide-react';
import {formatPercent} from '@/shared/lib/format';
import {FORM_SECTION, SHARE_FIELD, fieldRuleError, toTitleCase} from '@liugong/shared';
import {useEffect, useRef} from 'react';

/** The star of the Name column: the one input holds the first, middle and last name, so any of them being mandatory marks it. */
function NameStar() {
  const rules = useMandatoryRules();
  return NAME_PARTS.some(([code]) => isFieldMandatory(rules, code)) ? <RequiredAsterisk /> : null;
}

function displayNameOf(r: any) {
  if (r?.name && String(r.name).trim()) return String(r.name);
  return [r?.firstName, r?.middleName, r?.lastName].filter(Boolean).join(' ');
}

const NAME_PARTS = [
  ['FAP-FORM.SHAREHOLDERS-MANAGEMENT.FIRST-NAME', 'firstName'],
  ['FAP-FORM.SHAREHOLDERS-MANAGEMENT.MIDDLE-NAME', 'middleName'],
  ['FAP-FORM.SHAREHOLDERS-MANAGEMENT.LAST-NAME', 'lastName'],
] as const;

/** The business rule message of the full name: the first of its parts (first, middle, last name) that breaks a rule, once the name was changed (or forced on save). */
function NameRuleNote({row, forcedError}: {row: any; forcedError?: string}) {
  const rules = useAttachedRules();
  const name = displayNameOf(row);
  const opened = useRef(name);
  let error = '';
  if (name !== opened.current) {
    for (const [code, key] of NAME_PARTS) {
      error = fieldRuleError(code, rulesOf(rules, code), row?.[key] || '');
      if (error) break;
    }
  }
  const shown = error || forcedError || '';
  return shown ? (
    <small className="input-validation-error" role="alert" title={shown}>
      {shown}
    </small>
  ) : null;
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
  const {editing, setEditing, editorLocked, safeUUID, step2FieldError} = useLegalEditorContext();
  // what the shares may and must add up to comes from the rules on Share percentage (Master Data > Business Rules)
  const {max: maxTotal, exact: exactTotal} = useTotalLimits(SHARE_FIELD);
  // how many stakeholders this deed needs (Business Rules, by deed type)
  const minPeople = useMinRows(FORM_SECTION.FAP_STAKEHOLDERS)(editing?.type);
  const stepRootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!step2FieldError?.inlineKey || !stepRootRef.current) return;
    const selector = `[data-stakeholder-field="${CSS.escape(`${step2FieldError.personId}:${step2FieldError.inlineKey}`)}"]`;
    const cell = stepRootRef.current.querySelector<HTMLElement>(selector);
    if (!cell) return;
    cell.scrollIntoView({behavior: 'smooth', block: 'center', inline: 'nearest'});
    const control = cell.querySelector<HTMLElement>(
      'input:not([disabled]):not([readonly]), select:not([disabled]), button:not([disabled])',
    );
    const raf = window.requestAnimationFrame(() => {
      control?.focus({preventScroll: true});
    });
    return () => window.cancelAnimationFrame(raf);
  }, [step2FieldError?.personId, step2FieldError?.inlineKey, step2FieldError?.seq]);

  if (!editing) return null;

  const people: any[] = Array.isArray(editing.stakeholders) ? editing.stakeholders : [];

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
  const isComplete = people.length >= minPeople && !isExceeded && (exactTotal === null || Math.abs(totalShares - exactTotal) < 0.01);
  const missingShares = exactTotal === null ? 0 : Math.max(0, Math.round((exactTotal - totalShares) * 100) / 100);
  const extraShares = maxTotal === null ? 0 : Math.max(0, Math.round((totalShares - maxTotal) * 100) / 100);
  const mustTotal = exactTotal === null ? '' : ` Shares must add up to ${formatPercent(exactTotal)}% before you can submit.`;

  return (
    <div className="deed-editor-step" ref={stepRootRef}>
      <div className="deed-people-title">Who owns and manages the company in this deed?</div>

      <div className="deed-people-table-wrap">
        <div className="deed-people-head">
          <span>
            NAME
            <NameStar />
          </span>
          <span>
            ROLE
            <RequiredStar code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.POSITIONS" />
          </span>
          <span>
            SHARES
            <RequiredStar code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE" />
          </span>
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
              const rowKey = String(row.id || i);
              const rowInlineErr =
                step2FieldError &&
                step2FieldError.inlineKey &&
                (step2FieldError.personIndex === i || step2FieldError.personId === rowKey)
                  ? step2FieldError
                  : null;
              const nameForcedErr = rowInlineErr?.inlineKey === 'name' ? rowInlineErr.message : '';
              const positionsForcedErr = rowInlineErr?.inlineKey === 'positions' ? rowInlineErr.message : '';
              const shareForcedErr = rowInlineErr?.inlineKey === 'sharePercentage' ? rowInlineErr.message : '';
              return (
                <div className="deed-people-row" key={row.id || i}>
                  <div
                    data-stakeholder-field={`${rowKey}:name`}
                    className={nameForcedErr ? 'field-mandatory-highlight' : undefined}
                  >
                    <TextInput
                      data-rule-fields={NAME_PARTS.map(([code]) => code).join(' ')}
                      name={`personName-${row.id || i}`}
                      aria-label="Full name"
                      aria-invalid={!!nameForcedErr}
                      placeholder="Full name"
                      disabled={editorLocked}
                      value={nameVal}
                      onValueChange={v => {
                        const typed = toTitleCase(v);
                        updatePerson(i, {name: typed, ...splitNameParts(typed)});
                      }}
                      onBlur={() => {
                        const formatted = toTitleCase(nameVal);
                        if (formatted !== nameVal)
                          updatePerson(i, {name: formatted, ...splitNameParts(formatted)});
                      }}
                    />
                    <NameRuleNote row={row} forcedError={nameForcedErr} />
                  </div>
                  <div
                    data-stakeholder-field={`${rowKey}:positions`}
                    className={`deed-people-role-cell${positionsForcedErr ? ' field-mandatory-highlight' : ''}`}
                  >
                    <MasterSelect
                      fieldKey="positions"
                      dataField="FAP-FORM.SHAREHOLDERS-MANAGEMENT.POSITIONS"
                      value={String(row.positions || '')}
                      record={row}
                      ariaInvalid={!!positionsForcedErr}
                      disabled={editorLocked}
                      onChange={val => updatePerson(i, {positions: val})}
                    />
                    {positionsForcedErr && (
                      <small className="input-validation-error" role="alert" title={positionsForcedErr}>
                        {positionsForcedErr}
                      </small>
                    )}
                  </div>
                  <div
                    data-stakeholder-field={`${rowKey}:sharePercentage`}
                    className={shareForcedErr ? 'field-mandatory-highlight' : undefined}
                  >
                    <div
                      className={`deed-share-input-wrap${!isComplete && !isExceeded && people.length > 1 ? ' is-warn' : isExceeded || shareForcedErr ? ' is-over' : ''}`}
                    >
                      <NumberInput
                        fieldKey="sharePercentage"
                        data-field={SHARE_FIELD}
                        name={`sharePercentage-${row.id || i}`}
                        aria-label="Percentage share"
                        aria-invalid={!!shareForcedErr}
                        disabled={editorLocked}
                        value={
                          row.sharePercentage === '' || row.sharePercentage === undefined
                            ? ''
                            : row.sharePercentage
                        }
                        // the typed text is kept ("12." while typing 12.5); every reader takes it with Number/parseFloat
                        // an emptied input stays empty (not 0), so typing again does not give "015"; it is saved as 0
                        onValueChange={v => updatePerson(i, {sharePercentage: v})}
                      />
                      <span>%</span>
                    </div>
                    <FieldRuleNote
                      code="FAP-FORM.SHAREHOLDERS-MANAGEMENT.SHARE-PERCENTAGE"
                      value={
                        row.sharePercentage === '' || row.sharePercentage === undefined
                          ? ''
                          : row.sharePercentage
                      }
                    />
                    {shareForcedErr && (
                      <small className="input-validation-error" role="alert" title={shareForcedErr}>
                        {shareForcedErr}
                      </small>
                    )}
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
            {people.length < minPeople
              ? `Add at least ${minPeople} ${minPeople === 1 ? 'shareholder' : 'shareholders'}.${mustTotal}`
              : isComplete
                ? exactTotal === null ? 'Ready to submit.' : `Adds up to ${formatPercent(exactTotal)}%. Ready to submit.`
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
