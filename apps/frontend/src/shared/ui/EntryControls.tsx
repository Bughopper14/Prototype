/** Small controls for list editors (add an entry, delete an entry, a row input). Each variant reproduces one look that was repeated inline in the Pre-analysis form. */
import {keyOfDataField} from '@/shared/lib/data-field';
import {Plus, Trash2} from 'lucide-react';
import {useId, type ChangeEvent, type CSSProperties, type FocusEventHandler, type MouseEventHandler} from 'react';
import {DateInput} from '@/shared/ui/DateInput';
import {NumberInput} from '@/shared/ui/NumberInput';
import {TextInput} from '@/shared/ui/TextInput';
import type {NumberField, TextKind} from '@liugong/shared';

const WHOLE_NUMBER: NumberField = {kind: 'INTEGER', min: 0};

type AddVariant = 'solid' | 'light' | 'compact' | 'dashed';

const ADD_BASE: CSSProperties = {cursor: 'pointer'};
const ADD_STYLES: Record<AddVariant, CSSProperties> = {
  // filled blue button next to a list title ("Add Head Project (B)")
  solid: {display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '5px', padding: '4px 10px', fontSize: '0.72rem', fontWeight: 700, marginLeft: '4px'},
  // light blue bordered button with a plus icon ("Add Project")
  light: {display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: '5px', padding: '3px 8px', fontSize: '0.7rem', fontWeight: 700},
  // small light button above a table, the "+" is part of the label ("+ Add Finco")
  compact: {fontSize: '0.7rem', padding: '2px 8px', borderRadius: '4px', background: '#eff6ff', color: '#1e40af', border: '1px solid #bfdbfe'},
  // dashed full-width style add button ("Add Another Signatory")
  dashed: {display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.75rem', padding: '6px 14px', borderRadius: '5px', background: '#eff6ff', color: '#1d4ed8', border: '1.5px dashed #3b82f6', fontWeight: 700},
};
const ADD_ICON: Record<AddVariant, number | null> = {solid: 13, light: 12, compact: null, dashed: 14};

export function AddEntryButton({
  label,
  onClick,
  title,
  variant = 'light',
  id,
  style,
}: {
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  title?: string;
  variant?: AddVariant;
  id?: string;
  /** Overrides for the few places that differ slightly from the variant. */
  style?: CSSProperties;
}) {
  const icon = ADD_ICON[variant];
  return (
    <button type="button" id={id} onClick={onClick} title={title} style={{...ADD_BASE, ...ADD_STYLES[variant], ...style}}>
      {icon ? <Plus size={icon} /> : null}
      {icon ? <span>{label}</span> : label}
    </button>
  );
}

type DeleteVariant = 'text' | 'bordered' | 'icon';

export function DeleteEntryButton({
  onClick,
  title,
  label = 'Delete',
  size = 'sm',
  variant = 'text',
  id,
  style,
}: {
  onClick: MouseEventHandler<HTMLButtonElement>;
  title?: string;
  label?: string;
  /** sm: row level (small, regular weight); md: group level (bold). */
  size?: 'sm' | 'md';
  /** text: red text with trash icon; bordered: same inside a red bordered box; icon: only the trash icon (table rows). */
  variant?: DeleteVariant;
  id?: string;
  style?: CSSProperties;
}) {
  if (variant === 'icon') {
    return (
      <button type="button" id={id} onClick={onClick} title={title} style={{border: 'none', background: 'transparent', color: '#ef4444', cursor: 'pointer', ...style}}>
        <Trash2 size={13} />
      </button>
    );
  }
  if (variant === 'bordered') {
    return (
      <button
        type="button"
        id={id}
        onClick={onClick}
        title={title}
        style={{border: '1px solid #fecaca', background: '#fef2f2', color: '#ef4444', borderRadius: '4px', padding: '3px 8px', cursor: 'pointer', fontSize: '0.7rem', display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 700, ...style}}
      >
        <Trash2 size={12} />
        {label}
      </button>
    );
  }
  const md = size === 'md';
  return (
    <button
      type="button"
      id={id}
      onClick={onClick}
      title={title}
      style={{background: 'transparent', border: 'none', color: '#ef4444', cursor: 'pointer', padding: md ? '2px 6px' : '2px 4px', display: 'flex', alignItems: 'center', gap: md ? '4px' : '3px', fontSize: md ? '0.7rem' : '0.68rem', ...(md ? {fontWeight: 700} : {}), ...style}}
    >
      <Trash2 size={md ? 13 : 12} />
      <span>{label}</span>
    </button>
  );
}

type InputSize = 'table' | 'row' | 'cell';
const INPUT_STYLES: Record<InputSize, CSSProperties> = {
  // inside a table cell
  table: {width: '100%', padding: '4px', fontSize: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '3px'},
  // a field inside a list entry card
  row: {width: '100%', padding: '5px 8px', fontSize: '0.75rem', borderRadius: '4px', border: '1px solid #cbd5e1'},
  // a taller table cell input
  cell: {width: '100%', height: '34px', padding: '6px 8px', fontSize: '0.75rem', border: '1px solid #cbd5e1', borderRadius: '4px', boxSizing: 'border-box'},
};

export function EntryInput({
  value,
  onChange,
  onFocus,
  onClick,
  type = 'text',
  placeholder,
  dataField,
  ariaLabel,
  size = 'table',
  align,
  style,
  title,
  min,
  max,
  textKind,
}: {
  value: string | number;
  onChange: (value: string) => void;
  onFocus?: FocusEventHandler<HTMLInputElement>;
  onClick?: MouseEventHandler<HTMLInputElement>;
  type?: 'text' | 'date' | 'number';
  placeholder?: string;
  /** data-field: the field code (form.section.field), or a screen name for a part with no code. */
  dataField?: string;
  ariaLabel?: string;
  size?: InputSize;
  align?: 'right';
  style?: CSSProperties;
  title?: string;
  min?: string;
  max?: string;
  /** A text cell that only takes the characters of this kind (a person name). */
  textKind?: TextKind;
}) {
  // every entry input gets a stable id and name (the field key when there is one) and a label for assistive tools
  const uid = useId();
  const inputId = `entry-${uid}`;
  const inputName = keyOfDataField(dataField) || inputId;
  const accessibleName = ariaLabel || title || placeholder || keyOfDataField(dataField) || undefined;
  if (type === 'date') {
    return (
      <DateInput
        id={inputId}
        name={inputName}
        data-field={dataField}
        value={String(value ?? '')}
        aria-label={accessibleName}
        title={title}
        min={min}
        max={max}
        onValueChange={onChange}
        onFocus={onFocus}
        onClick={onClick}
        style={{...INPUT_STYLES[size], ...(align ? {textAlign: align} : {}), ...style}}
      />
    );
  }
  if (type === 'number') {
    // a number cell of a list (the unit quantity) takes whole numbers only, through the shared NumberInput
    return (
      <NumberInput
        field={WHOLE_NUMBER}
        id={inputId}
        name={inputName}
        data-field={dataField}
        value={value}
        placeholder={placeholder}
        aria-label={accessibleName}
        title={title}
        onValueChange={onChange}
        onFocus={onFocus}
        onClick={onClick}
        style={{...INPUT_STYLES[size], ...(align ? {textAlign: align} : {}), ...style}}
      />
    );
  }
  if (textKind) {
    return (
      <TextInput
        kind={textKind}
        id={inputId}
        name={inputName}
        data-field={dataField}
        value={value}
        placeholder={placeholder}
        aria-label={accessibleName}
        title={title}
        onValueChange={onChange}
        onFocus={onFocus}
        onClick={onClick}
        style={{...INPUT_STYLES[size], ...(align ? {textAlign: align} : {}), ...style}}
      />
    );
  }
  return (
    <input
      id={inputId}
      name={inputName}
      type={type}
      data-field={dataField}
      value={value}
      placeholder={placeholder}
      aria-label={accessibleName}
      title={title}
      onChange={(e: ChangeEvent<HTMLInputElement>) => onChange(e.target.value)}
      onFocus={onFocus}
      onClick={onClick}
      style={{...INPUT_STYLES[size], ...(align ? {textAlign: align} : {}), ...style}}
    />
  );
}
