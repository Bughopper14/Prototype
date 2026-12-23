/**
 * Centered "New application" modal dialog.
 * Covers all 6 flows:
 *  1. Create application for a new customer
 *  2. Create application for an existing customer
 *  3. Inline validation when required fields are empty
 *  4. Existing customer not found -> switch & prefill as new customer
 *  5. Change PIC Marketing (searchable user list, defaults to current user)
 *  6. Company name already registered -> inline warning to switch & select existing customer
 */
import {api} from '@/shared/lib/api';
import {useSession} from '@/shared/lib/session';
import {masterEntries, refreshMasterData, useMasterData} from '@/shared/master-data';
import {COMPANY_NAME_FIELD, companyNameKey, fieldRuleError, formatCompanyName, label} from '@liugong/shared';
import {isFieldMandatory, rulesOf, useAttachedRules, useMandatoryRules} from '@/shared/master-data';
import {
  ArrowRight,
  Check,
  ChevronDown,
  CircleHelp,
  LayoutGrid,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import {useEffect, useMemo, useRef, useState} from 'react';
import {useClickOutside} from '@/shared/lib/useClickOutside';
import {useEscapeKey} from '@/shared/lib/useEscapeKey';

type Kind = 'NEW' | 'EXISTING';

/** The Branch field of the FAP form: it must be picked here only when the workflow marks it mandatory. */
const BRANCH_FIELD = 'FAP-FORM.REGISTRATION-OFFICE-COMPANY-DOMICILE.BRANCH-CODE';

export type CreatedApplicationInfo = {
  id: string;
  applicationNumber: string;
  companyName: string;
};

type MarketingPicUser = {
  id: number;
  username: string;
  fullName?: string | null;
  departmentName?: string | null;
  departmentCode?: string | null;
};

function customerSubtitle(c: any): string {
  const npwp = String(c.npwp ?? '').trim();
  const nib = String(c.nib ?? '').trim();
  return [
    npwp && `NPWP ${npwp}`,
    nib && `NIB ${nib}`,
    c.companyType && label(c.companyType),
  ]
    .filter(Boolean)
    .join(' - ');
}

/** Custom Branch dropdown matching the mockup popover style. */
function BranchPicker({
  branches,
  value,
  hasError,
  onChange,
}: {
  branches: {value: string; name: string}[];
  value: string;
  hasError?: boolean;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const [popStyle, setPopStyle] = useState<React.CSSProperties | undefined>(undefined);
  const boxRef = useRef<HTMLDivElement>(null);
  const selected = branches.find(b => b.value === value);

  useClickOutside(boxRef, () => setOpen(false));

  const formatBranch = (b: {value: string; name: string}) =>
    b.name && b.name !== b.value ? `${b.name}` : b.value;

  const openAndFocus = () => {
    const idx = branches.findIndex(b => b.value === value);
    setActiveIdx(idx >= 0 ? idx : branches.length > 0 ? 0 : -1);
    if (boxRef.current) {
      const rect = boxRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 12;
      const spaceAbove = rect.top - 12;
      const flipUp = spaceBelow < 220 && spaceAbove > spaceBelow;
      const maxH = Math.max(120, Math.min(260, Math.floor(flipUp ? spaceAbove : spaceBelow)));
      setPopStyle(flipUp ? {top: 'auto', bottom: 'calc(100% + 4px)', maxHeight: maxH} : {maxHeight: maxH});
    }
    setOpen(true);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (!branches.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) openAndFocus();
      else setActiveIdx(i => (i + 1) % branches.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openAndFocus();
      else setActiveIdx(i => (i <= 0 ? branches.length - 1 : i - 1));
    } else if (e.key === 'Enter' || e.key === ' ') {
      if (open && activeIdx >= 0 && branches[activeIdx]) {
        e.preventDefault();
        onChange(branches[activeIdx].value);
        setOpen(false);
      } else if (!open) {
        e.preventDefault();
        openAndFocus();
      }
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div className="na-picker" ref={boxRef}>
      <button
        type="button"
        className={`na-control na-select-btn ${open ? 'is-open' : ''} ${hasError ? 'is-invalid' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="Branch"
        aria-activedescendant={open && activeIdx >= 0 && branches[activeIdx] ? `na-branch-opt-${activeIdx}` : undefined}
        onClick={() => (open ? setOpen(false) : openAndFocus())}
        onKeyDown={handleKeyDown}
      >
        <span className={selected ? 'na-select-val' : 'na-select-ph'}>
          {selected ? formatBranch(selected) : 'Select branch'}
        </span>
        <ChevronDown size={15} className={`na-chevron ${open ? 'rot' : ''}`} />
      </button>

      {open && (
        <div className="na-popover na-branch-pop" role="listbox" aria-label="Branches" style={popStyle}>
          <ul className="na-pop-list" role="none">
            {branches.map((b, i) => {
              const active = b.value === value;
              const focused = i === activeIdx;
              return (
                <li
                  key={b.value}
                  id={`na-branch-opt-${i}`}
                  role="option"
                  aria-selected={active}
                  className={`na-pop-item ${active ? 'on' : ''} ${focused ? 'kbd-active' : ''}`}
                  style={focused ? {background: active ? undefined : '#f1f5f9'} : undefined}
                  onMouseEnter={() => setActiveIdx(i)}
                  onMouseDown={e => {
                    e.preventDefault();
                    onChange(b.value);
                    setOpen(false);
                  }}
                >
                  <span className="na-branch-item-text">
                    <b>{formatBranch(b)}</b>
                  </span>
                  {active && <Check size={14} className="na-check" />}
                </li>
              );
            })}
            {!branches.length && <li className="na-pop-empty-simple">No active branches</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/** Searchable PIC Marketing dropdown (Flow 5), defaulting to the logged-in user. */
function MarketingPicPicker({
  users,
  value,
  currentUserId,
  hasError,
  onChange,
}: {
  users: MarketingPicUser[];
  value: number | '';
  currentUserId: number | null;
  hasError?: boolean;
  onChange: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const chosen = users.find(u => u.id === value);
  const displayName = (u: MarketingPicUser) => u.fullName || u.username;
  const initialOf = (u: MarketingPicUser) =>
    displayName(u)
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map(w => w.charAt(0))
      .join('')
      .toUpperCase() || 'U';

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    const list = users.filter(
      u =>
        !t ||
        (u.fullName || '').toLowerCase().includes(t) ||
        (u.username || '').toLowerCase().includes(t) ||
        (u.departmentName || '').toLowerCase().includes(t) ||
        (u.departmentCode || '').toLowerCase().includes(t),
    );
    // Keep current user at top when not filtering or matching
    return [...list].sort((a, b) => {
      if (a.id === currentUserId && b.id !== currentUserId) return -1;
      if (b.id === currentUserId && a.id !== currentUserId) return 1;
      return displayName(a).localeCompare(displayName(b));
    });
  }, [users, q, currentUserId]);

  useClickOutside(boxRef, () => setOpen(false));

  useEffect(() => {
    if (open) {
      setQ('');
      requestAnimationFrame(() => searchRef.current?.focus());
    }
  }, [open]);

  return (
    <div className="na-picker" ref={boxRef}>
      <button
        type="button"
        className={`na-control na-select-btn ${open ? 'is-open' : ''} ${hasError ? 'is-invalid' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label="PIC Marketing"
        onClick={() => setOpen(o => !o)}
      >
        {chosen ? (
          <span className="na-select-val">
            {displayName(chosen)}
            {chosen.id === currentUserId ? ' (me)' : ''}
          </span>
        ) : (
          <span className="na-select-ph">Select PIC Marketing</span>
        )}
        <ChevronDown size={15} className={`na-chevron ${open ? 'rot' : ''}`} />
      </button>

      {open && (
        <div className="na-popover na-pic-pop">
          <div className="na-pop-search">
            <Search size={14} />
            <input name="picMarketingSearch"
              ref={searchRef}
              type="text"
              value={q}
              placeholder="Search user…"
              aria-label="Search PIC Marketing"
              onChange={e => setQ(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Escape') {
                  e.stopPropagation();
                  setOpen(false);
                }
                if (e.key === 'Enter' && shown.length) {
                  e.preventDefault();
                  onChange(shown[0].id);
                  setOpen(false);
                }
              }}
            />
          </div>
          <ul className="na-pop-list" role="listbox">
            {shown.map(u => {
              const active = u.id === value;
              const isMe = u.id === currentUserId;
              const dept = u.departmentCode || u.departmentName || '';
              return (
                <li
                  key={u.id}
                  role="option"
                  aria-selected={active}
                  className={`na-pop-item ${active ? 'on' : ''}`}
                  onMouseDown={e => {
                    e.preventDefault();
                    onChange(u.id);
                    setOpen(false);
                  }}
                >
                  <span className="na-pic-row">
                    <span className={`na-pic-avatar ${isMe ? 'me' : ''}`}>{initialOf(u)}</span>
                    <span className="na-pic-meta">
                      <b>
                        {displayName(u)}
                        {isMe ? ' (me)' : ''}
                      </b>
                    </span>
                  </span>
                  <span className="na-pic-right">{dept && <span className="na-dept-pill">{dept}</span>}</span>
                </li>
              );
            })}
            {!shown.length && <li className="na-pop-empty-simple">No PIC found</li>}
          </ul>
        </div>
      )}
    </div>
  );
}

/**
 * Existing Customer field (Flows 2 & 4):
 * - Searchable dropdown by company name, NPWP, or NIB
 * - Empty state offers "+ Create '...' as new customer" (Flow 4)
 * - Selected state renders a customer summary chip with clear button (Flow 2 Screen 3 & Flow 6 Screen 2)
 */
function ExistingCustomerField({
  customers,
  value,
  hasError,
  onSelect,
  onClear,
  onCreateAsNew,
}: {
  customers: any[];
  value: string;
  hasError?: boolean;
  onSelect: (id: string) => void;
  onClear: () => void;
  onCreateAsNew: (typedName: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const chosen = useMemo(() => customers.find(c => c.id === value), [customers, value]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return customers;
    return customers.filter(c =>
      `${c.companyName || ''} ${c.npwp || ''} ${c.nib || ''} ${c.customerNo || ''}`.toLowerCase().includes(t),
    );
  }, [customers, q]);

  useClickOutside(boxRef, () => setOpen(false));

  if (chosen) {
    const sub = customerSubtitle(chosen);
    return (
      <div className="na-selected-customer">
        <span className="na-selected-icon">
          <LayoutGrid size={16} />
        </span>
        <span className="na-selected-info">
          <b>{chosen.companyName}</b>
          <small>{sub || 'Registered customer'}</small>
        </span>
        <button
          type="button"
          className="na-selected-clear"
          aria-label="Change customer"
          onClick={() => {
            onClear();
            setQ('');
            setOpen(true);
            requestAnimationFrame(() => inputRef.current?.focus());
          }}
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <div className="na-picker" ref={boxRef}>
      <div className={`na-search-input-wrap ${open ? 'is-open' : ''} ${hasError ? 'is-invalid' : ''}`}>
        <Search size={15} className="na-search-lead" />
        <input name="customerSearch"
          ref={inputRef}
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-label="Customer"
          autoComplete="off"
          placeholder="Search company name, NPWP, or NIB"
          value={q}
          onFocus={() => setOpen(true)}
          onChange={e => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              setOpen(false);
            }
            if (e.key === 'Enter' && open && shown.length) {
              e.preventDefault();
              onSelect(shown[0].id);
              setOpen(false);
            }
          }}
        />
        {q && (
          <button
            type="button"
            className="na-input-clear"
            aria-label="Clear search"
            onClick={() => {
              setQ('');
              inputRef.current?.focus();
            }}
          >
            <X size={13} />
          </button>
        )}
      </div>

      {open && (
        <div className="na-popover na-customer-pop">
          {shown.length > 0 ? (
            <>
              <div className="na-pop-meta-bar">
                {q.trim()
                  ? `${shown.length} matching customer${shown.length === 1 ? '' : 's'}`
                  : `${customers.length} registered customer${customers.length === 1 ? '' : 's'}`}
              </div>
              <ul className="na-pop-list" role="listbox">
                {shown.slice(0, 50).map(c => {
                  const sub = customerSubtitle(c);
                  return (
                    <li
                      key={c.id}
                      role="option"
                      aria-selected={c.id === value}
                      className="na-pop-item"
                      onMouseDown={e => {
                        e.preventDefault();
                        onSelect(c.id);
                        setOpen(false);
                      }}
                    >
                      <span className="na-cust-item">
                        <b>{c.companyName}</b>
                        {sub && <small>{sub}</small>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <div className="na-empty-customer">
              <p>
                {q.trim() ? `No customer found for \u201C${q.trim()}\u201D` : 'No registered customers yet'}
              </p>
              {q.trim() && (
                <button
                  type="button"
                  className="na-switch-new-btn"
                  onMouseDown={e => {
                    e.preventDefault();
                    setOpen(false);
                    onCreateAsNew(q.trim());
                  }}
                >
                  <span>Create as new customer</span>
                  <ArrowRight size={13} />
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function NewApplicationModal({
  customers,
  preselectedCustomerId,
  onClose,
  onCreated,
}: {
  customers: any[];
  preselectedCustomerId?: string;
  onClose: () => void;
  onCreated: (created: CreatedApplicationInfo) => void;
}) {
  const sessionUser = useSession();
  const currentUserId = sessionUser?.portalUserId ? Number(sessionUser.portalUserId) : null;
  const master = useMasterData();

  const [kind, setKind] = useState<Kind>(preselectedCustomerId ? 'EXISTING' : 'NEW');
  const [companyName, setCompanyName] = useState('');
  const [customerId, setCustomerId] = useState(preselectedCustomerId || '');
  const [branchCode, setBranchCode] = useState('');
  const [marketingPics, setMarketingPics] = useState<MarketingPicUser[]>([]);
  const [mktPicId, setMktPicId] = useState<number | ''>(currentUserId ?? '');
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [apiError, setApiError] = useState('');

  const companyInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void refreshMasterData().catch(() => {});
  }, []);

  const branches = useMemo(
    () => (masterEntries(master, 'branchCode', {}) || []).filter((b: any) => b.active),
    [master],
  );

  // Auto-select only when there is a single active branch; with 2+ branches the user picks explicitly.
  useEffect(() => {
    if (branches.length === 1) {
      if (branchCode !== branches[0].value) setBranchCode(branches[0].value);
    } else if (branchCode && !branches.some((b: any) => b.value === branchCode)) {
      setBranchCode('');
    }
  }, [branches, branchCode]);

  const sortedCustomers = useMemo(
    () =>
      [...customers].sort((a, b) => String(a.companyName || '').localeCompare(String(b.companyName || ''))),
    [customers],
  );

  useEffect(() => {
    if (preselectedCustomerId) {
      setKind('EXISTING');
      setCustomerId(preselectedCustomerId);
    }
  }, [preselectedCustomerId]);

  // Only users who may edit applications can be PIC Marketing (the server refuses anyone else); a creator who may not
  // edit applications is not offered and picks another PIC.
  useEffect(() => {
    api('/marketing-pics')
      .then((data: any) => {
        if (Array.isArray(data)) {
          setMarketingPics(data);
          setMktPicId(prev => (prev !== '' && !data.some((u: any) => u.id === prev) ? '' : prev));
        }
      })
      .catch(() => undefined);
  }, [currentUserId]);

  useEffect(() => {
    if (currentUserId) setMktPicId(prev => (prev === '' ? currentUserId : prev));
  }, [currentUserId]);

  // Close modal on Escape key; the page behind does not scroll while the modal is open
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  useEscapeKey(onClose, !busy);

  // Flow 6: the typed new company name is a registered customer's: Create stays off until that customer is used (the server refuses it
  // too); another legal form (PT vs CV) is another company and shows nothing (user, 21/12)
  const duplicateCustomer = useMemo(() => {
    if (kind !== 'NEW') return null;
    const key = companyNameKey(companyName);
    return key ? sortedCustomers.find(c => companyNameKey(c.companyName) === key) || null : null;
  }, [kind, companyName, sortedCustomers]);

  // Flow 3: Field-level validation
  const companyMissing = kind === 'NEW' && !companyName.trim();
  // the business rules of the company name field (Master Data > Business Rules)
  const companyRules = rulesOf(useAttachedRules(), COMPANY_NAME_FIELD);
  const companyInvalidMsg = kind === 'NEW' && !companyMissing ? fieldRuleError(COMPANY_NAME_FIELD, companyRules, formatCompanyName(companyName.trim())) : '';
  const customerMissing = kind === 'EXISTING' && !customerId;
  // Branch is required only when the workflow marks it mandatory (the active workflow's rules: a new application starts there)
  const branchRequired = isFieldMandatory(useMandatoryRules(), BRANCH_FIELD);
  const branchMissing = branchRequired && branches.length > 0 && !branchCode;
  const picMissing = !mktPicId;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    setApiError('');

    if (companyMissing || companyInvalidMsg || customerMissing || branchMissing || picMissing || duplicateCustomer) {
      return;
    }

    setBusy(true);
    try {
      const formattedName = formatCompanyName(companyName.trim());
      const extra = {
        ...(branchCode ? {branchCode} : {}),
        ...(mktPicId ? {mktPicId: Number(mktPicId)} : {}),
      };
      const body =
        kind === 'NEW'
          ? {
              companyName: formattedName,
              customer: {companyName: formattedName},
              customerCategory: 'NEW',
              ...extra,
            }
          : {
              customerId,
              customerCategory: 'EXISTING',
              ...extra,
            };

      const application = await api('/applications', 'POST', body);
      const chosenCust = sortedCustomers.find(c => c.id === customerId);
      onCreated({
        id: application.id,
        applicationNumber: application.applicationNumber || application.id,
        companyName:
          application.companyName ||
          (kind === 'NEW' ? formattedName : chosenCust?.companyName || 'Application'),
      });
    } catch (err: any) {
      setApiError(err?.message || 'Could not create application.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="modal-scrim na-modal-scrim"
      onMouseDown={e => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <section className="na-modal" role="dialog" aria-modal="true" aria-labelledby="na-modal-title">
        <div className="na-modal-head">
          <h2 id="na-modal-title">New application</h2>
          <button type="button" className="na-close-btn" onClick={onClose} disabled={busy} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="na-modal-body">
            {apiError && <div className="na-api-error">{apiError}</div>}

            {/* Segmented Customer Type Toggle */}
            <div className="na-field">
              <span className="na-label">Customer</span>
              <div className="na-segmented" role="radiogroup" aria-label="Customer type">
                <button
                  type="button"
                  role="radio"
                  aria-checked={kind === 'NEW'}
                  className={kind === 'NEW' ? 'on' : ''}
                  onClick={() => {
                    setKind('NEW');
                    setSubmitted(false);
                    setApiError('');
                  }}
                >
                  New customer
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={kind === 'EXISTING'}
                  className={kind === 'EXISTING' ? 'on' : ''}
                  onClick={() => {
                    setKind('EXISTING');
                    setSubmitted(false);
                    setApiError('');
                  }}
                >
                  Existing customer
                </button>
              </div>
            </div>

            {/* Company Name (New) or Customer Search (Existing) */}
            {kind === 'NEW' ? (
              <div className="na-field">
                <label htmlFor="na-company-name" className="na-label">
                  <span>
                    Company name<i className="na-req">*</i>
                  </span>
                </label>
                <input name="companyName"
                  data-field={COMPANY_NAME_FIELD}
                  ref={companyInputRef}
                  id="na-company-name"
                  type="text"
                  autoFocus
                  autoComplete="off"
                  className={`na-control na-text-input ${submitted && (companyMissing || companyInvalidMsg) ? 'is-invalid' : ''}`}
                  placeholder="e.g. PT Maju Bersama"
                  value={companyName}
                  onChange={e => setCompanyName(e.target.value)}
                  onBlur={() => setCompanyName(prev => formatCompanyName(prev.trim()))}
                />
                {submitted && companyMissing && (
                  <span className="na-field-error">Company name is required</span>
                )}
                {!companyMissing && companyInvalidMsg && (
                  <span className="na-field-error">{companyInvalidMsg}</span>
                )}

                {/* Flow 6: the name is already registered */}
                {duplicateCustomer && (
                  <div className="na-dup-banner" role="status">
                    <span className="na-dup-text">
                      <CircleHelp size={16} />
                      <span>Already registered. Use the existing customer to continue.</span>
                    </span>
                    <button
                      type="button"
                      className="na-dup-action"
                      onClick={() => {
                        setKind('EXISTING');
                        setCustomerId(duplicateCustomer.id);
                        setSubmitted(false);
                      }}
                    >
                      <span>Use existing customer</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="na-field">
                <span className="na-label">
                  Company<i className="na-req">*</i>
                </span>
                <ExistingCustomerField
                  customers={sortedCustomers}
                  value={customerId}
                  hasError={submitted && customerMissing}
                  onSelect={id => setCustomerId(id)}
                  onClear={() => setCustomerId('')}
                  onCreateAsNew={typed => {
                    setKind('NEW');
                    setCompanyName(formatCompanyName(typed));
                    setCustomerId('');
                    setSubmitted(false);
                    requestAnimationFrame(() => companyInputRef.current?.focus());
                  }}
                />
                {submitted && customerMissing && <span className="na-field-error">Select a customer</span>}
              </div>
            )}

            {/* Two-column row: Branch + PIC Marketing */}
            <div className="na-grid-2">
              {
                <div className="na-field">
                  <span className="na-label">Branch{branchRequired && branches.length > 1 && <i className="na-req">*</i>}</span>
                  {branches.length > 1 ? (
                    <BranchPicker
                      branches={branches}
                      value={branchCode}
                      hasError={submitted && branchMissing}
                      onChange={code => setBranchCode(code)}
                    />
                  ) : (
                    /* A single branch is chosen automatically, so there is nothing to pick. */
                    <div className="na-control na-select-btn na-static" aria-label="Branch">
                      {branches[0] ? (
                        <span className="na-select-val">{branches[0].name || branches[0].value}</span>
                      ) : (
                        <span className="na-select-ph">No branch set up</span>
                      )}
                    </div>
                  )}
                  {submitted && branchMissing && <span className="na-field-error">Select a branch</span>}
                </div>
              }

              <div className="na-field">
                <span className="na-label">PIC marketing</span>
                <MarketingPicPicker
                  users={marketingPics}
                  value={mktPicId}
                  currentUserId={currentUserId}
                  hasError={submitted && picMissing}
                  onChange={id => setMktPicId(id)}
                />
                {submitted && picMissing && <span className="na-field-error">PIC Marketing is required</span>}
              </div>
            </div>
          </div>

          <div className="na-modal-foot">
            <button type="button" className="button na-btn-cancel" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="button primary na-btn-submit" disabled={busy || !!duplicateCustomer}>
              {busy ? (
                <>
                  <Loader2 size={15} className="spin" />
                  <span>Creating…</span>
                </>
              ) : (
                <span>Create application</span>
              )}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
