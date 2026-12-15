/** The date filter of a list toolbar: a button that opens quick ranges, From / To and two calendars. Used by the application list and Activity. */
import '@/modules/crm/applications/components/ApplicationTable.css';
import {Calendar, ChevronLeft, ChevronRight} from 'lucide-react';
import {useCallback, useLayoutEffect, useMemo, useRef, useState} from 'react';
import {useClickOutside} from '@/shared/lib/useClickOutside';

const QUICK_RANGES = [
  { key: 'TODAY', label: 'Today' },
  { key: 'YESTERDAY', label: 'Yesterday' },
  { key: '7D', label: 'Last 7 days' },
  { key: '30D', label: 'Last 30 days' },
  { key: 'THIS_MONTH', label: 'This month' },
  { key: 'LAST_MONTH', label: 'Last month' },
  { key: 'CUSTOM', label: 'Custom range' },
];

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

const WEEKDAY_HEADERS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function formatInputDate(d: Date | null): string {
  if (!d || isNaN(d.getTime())) return '';
  const day = String(d.getDate()).padStart(2, '0');
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const year = d.getFullYear();
  return `${day}/${month}/${year}`;
}

function parseDateInput(str: string): Date | null {
  if (!str || !str.trim()) return null;
  const parts = str.trim().split(/[/.-]/);
  if (parts.length === 3) {
    const d = parseInt(parts[0], 10);
    const m = parseInt(parts[1], 10) - 1;
    let y = parseInt(parts[2], 10);
    if (y < 100) y += 2000;
    if (!isNaN(d) && !isNaN(m) && !isNaN(y) && d >= 1 && d <= 31 && m >= 0 && m <= 11) {
      const date = new Date(y, m, d);
      if (date.getFullYear() === y && date.getMonth() === m && date.getDate() === d) {
        return date;
      }
    }
  }
  return null;
}

function isSameDay(d1: Date | null, d2: Date | null): boolean {
  if (!d1 || !d2) return false;
  return (
    d1.getFullYear() === d2.getFullYear() &&
    d1.getMonth() === d2.getMonth() &&
    d1.getDate() === d2.getDate()
  );
}

function isBetween(target: Date, start: Date | null, end: Date | null): boolean {
  if (!start || !end) return false;
  const t = new Date(target.getFullYear(), target.getMonth(), target.getDate()).getTime();
  const s = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const e = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
  return t > s && t < e;
}

function getMonthCalendarDays(year: number, month: number) {
  const firstDayDate = new Date(year, month, 1);
  const startDayOfWeek = (firstDayDate.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const cells: ({ date: Date; day: number } | null)[] = [];
  for (let i = 0; i < startDayOfWeek; i++) {
    cells.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    cells.push({
      date: new Date(year, month, d),
      day: d,
    });
  }
  return cells;
}

interface DateRangeFilterProps {
  from: Date | null;
  to: Date | null;
  onChange: (from: Date | null, to: Date | null) => void;
  /** What is filtered by date, shown at the foot of the picker: "Application date". */
  footerLabel: string;
}

export function DateRangeFilter({from: dateFrom, to: dateTo, onChange, footerLabel}: DateRangeFilterProps) {
  const [appliedRange, setAppliedRange] = useState<string>('CUSTOM');
  const [datePopoverOpen, setDatePopoverOpen] = useState(false);
  const [tempDateFrom, setTempDateFrom] = useState<Date | null>(null);
  const [tempDateTo, setTempDateTo] = useState<Date | null>(null);
  const [tempQuickRange, setTempQuickRange] = useState<string>('CUSTOM');
  const [tempFromInput, setTempFromInput] = useState<string>('');
  const [tempToInput, setTempToInput] = useState<string>('');
  const [calendarViewDate, setCalendarViewDate] = useState<Date>(() => new Date());
  const [popoverPos, setPopoverPos] = useState<{top: number; left: number} | null>(null);
  const datePopoverRef = useRef<HTMLDivElement>(null);
  const popoverPanelRef = useRef<HTMLDivElement>(null);

  const updatePopoverPosition = useCallback(() => {
    const triggerEl = datePopoverRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const margin = 16;
    const width = popoverPanelRef.current?.offsetWidth || Math.min(650, window.innerWidth - margin * 2);
    const maxLeft = Math.max(margin, window.innerWidth - width - margin);
    const left = Math.min(Math.max(rect.left, margin), maxLeft);
    setPopoverPos({top: rect.bottom + 6, left});
  }, []);

  useLayoutEffect(() => {
    if (!datePopoverOpen) {
      setPopoverPos(null);
      return;
    }
    updatePopoverPosition();
    window.addEventListener('resize', updatePopoverPosition);
    window.addEventListener('scroll', updatePopoverPosition, true);
    return () => {
      window.removeEventListener('resize', updatePopoverPosition);
      window.removeEventListener('scroll', updatePopoverPosition, true);
    };
  }, [datePopoverOpen, updatePopoverPosition]);

  useClickOutside(datePopoverRef, () => setDatePopoverOpen(false), datePopoverOpen);

  const openDatePopover = () => {
    setTempDateFrom(dateFrom);
    setTempDateTo(dateTo);
    setTempQuickRange(!dateFrom && !dateTo ? 'CUSTOM' : appliedRange);
    setTempFromInput(dateFrom ? formatInputDate(dateFrom) : '');
    setTempToInput(dateTo ? formatInputDate(dateTo) : '');
    if (dateTo) {
      setCalendarViewDate(new Date(dateTo.getFullYear(), dateTo.getMonth(), 1));
    } else if (dateFrom) {
      setCalendarViewDate(new Date(dateFrom.getFullYear(), dateFrom.getMonth(), 1));
    } else {
      const now = new Date();
      setCalendarViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
    }
    setDatePopoverOpen(prev => !prev);
  };

  const handleSelectQuickRange = (rangeKey: string) => {
    const now = new Date();
    let from: Date | null = null;
    let to: Date | null = null;

    if (rangeKey === 'TODAY') {
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (rangeKey === 'YESTERDAY') {
      const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      from = yest;
      to = yest;
    } else if (rangeKey === '7D') {
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
      to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (rangeKey === '30D') {
      from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
      to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (rangeKey === 'THIS_MONTH') {
      from = new Date(now.getFullYear(), now.getMonth(), 1);
      to = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    } else if (rangeKey === 'LAST_MONTH') {
      from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      to = new Date(now.getFullYear(), now.getMonth(), 0);
    } else if (rangeKey === 'CUSTOM') {
      setTempQuickRange('CUSTOM');
      return;
    }

    setTempQuickRange(rangeKey);
    setTempDateFrom(from);
    setTempDateTo(to);
    setTempFromInput(formatInputDate(from));
    setTempToInput(formatInputDate(to));
    if (to) {
      setCalendarViewDate(new Date(to.getFullYear(), to.getMonth(), 1));
    }
    onChange(from, to);
    setAppliedRange(rangeKey);
  };

  const handleDayClick = (clickedDate: Date) => {
    setTempQuickRange('CUSTOM');
    if (!tempDateFrom || (tempDateFrom && tempDateTo)) {
      setTempDateFrom(clickedDate);
      setTempDateTo(null);
      setTempFromInput(formatInputDate(clickedDate));
      setTempToInput('');
    } else {
      if (clickedDate.getTime() < tempDateFrom.getTime()) {
        setTempDateTo(tempDateFrom);
        setTempDateFrom(clickedDate);
        setTempFromInput(formatInputDate(clickedDate));
        setTempToInput(formatInputDate(tempDateFrom));
      } else {
        setTempDateTo(clickedDate);
        setTempToInput(formatInputDate(clickedDate));
      }
    }
  };

  const handleFromInputChange = (val: string) => {
    setTempFromInput(val);
    const parsed = parseDateInput(val);
    if (parsed) {
      setTempDateFrom(parsed);
      setTempQuickRange('CUSTOM');
      setCalendarViewDate(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  };

  const handleToInputChange = (val: string) => {
    setTempToInput(val);
    const parsed = parseDateInput(val);
    if (parsed) {
      setTempDateTo(parsed);
      setTempQuickRange('CUSTOM');
      setCalendarViewDate(new Date(parsed.getFullYear(), parsed.getMonth(), 1));
    }
  };

  const handleApplyDateFilter = () => {
    onChange(tempDateFrom, tempDateTo);
    setAppliedRange(tempQuickRange);
    setDatePopoverOpen(false);
  };

  const handleCancelDateFilter = () => {
    setDatePopoverOpen(false);
  };

  const selectedDaysCount = useMemo(() => {
    if (!tempDateFrom) return 0;
    if (!tempDateTo) return 1;
    const diffTime = Math.abs(tempDateTo.getTime() - tempDateFrom.getTime());
    return Math.round(diffTime / (1000 * 60 * 60 * 24)) + 1;
  }, [tempDateFrom, tempDateTo]);

  const rightMonthDate = useMemo(() => {
    return new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth(), 1);
  }, [calendarViewDate]);

  const leftMonthDate = useMemo(() => {
    return new Date(calendarViewDate.getFullYear(), calendarViewDate.getMonth() - 1, 1);
  }, [calendarViewDate]);

  const leftMonthDays = useMemo(() => {
    return getMonthCalendarDays(leftMonthDate.getFullYear(), leftMonthDate.getMonth());
  }, [leftMonthDate]);

  const rightMonthDays = useMemo(() => {
    return getMonthCalendarDays(rightMonthDate.getFullYear(), rightMonthDate.getMonth());
  }, [rightMonthDate]);

  const dateButtonLabel = useMemo(() => {
    if (!dateFrom && !dateTo) {
      return 'Date: Any time';
    }
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    if (dateFrom && dateTo) {
      if (isSameDay(dateFrom, dateTo)) {
        return `Date: ${dateFrom.getDate()} ${months[dateFrom.getMonth()]} ${dateFrom.getFullYear()}`;
      }
      if (dateFrom.getMonth() === dateTo.getMonth() && dateFrom.getFullYear() === dateTo.getFullYear()) {
        return `Date: ${dateFrom.getDate()} – ${dateTo.getDate()} ${months[dateTo.getMonth()]} ${dateTo.getFullYear()}`;
      }
      if (dateFrom.getFullYear() === dateTo.getFullYear()) {
        return `Date: ${dateFrom.getDate()} ${months[dateFrom.getMonth()]} – ${dateTo.getDate()} ${months[dateTo.getMonth()]} ${dateTo.getFullYear()}`;
      }
      return `Date: ${dateFrom.getDate()} ${months[dateFrom.getMonth()]} ${dateFrom.getFullYear()} – ${dateTo.getDate()} ${months[dateTo.getMonth()]} ${dateTo.getFullYear()}`;
    }
    if (dateFrom) {
      return `Date: From ${dateFrom.getDate()} ${months[dateFrom.getMonth()]} ${dateFrom.getFullYear()}`;
    }
    if (dateTo) {
      return `Date: Up to ${dateTo.getDate()} ${months[dateTo.getMonth()]} ${dateTo.getFullYear()}`;
    }
    return 'Date: Any time';
  }, [dateFrom, dateTo]);

  return (
    <div className="app-table-select-wrapper" ref={datePopoverRef}>
      <Calendar size={13} className="app-table-select-icon" />
      <button
        type="button"
        className={`app-table-filter-select has-left-icon ${dateFrom || dateTo ? 'is-active' : ''}`}
        onClick={openDatePopover}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          textAlign: 'left',
        }}
      >
        <span>{dateButtonLabel}</span>
      </button>

      {datePopoverOpen && (
        <div
          ref={popoverPanelRef}
          className="app-date-dropdown-popover"
          style={
            popoverPos
              ? {position: 'fixed', top: popoverPos.top, left: popoverPos.left, right: 'auto'}
              : undefined
          }
        >
          <div className="app-date-popover-body">
            {/* Left Column: Quick Range */}
            <div className="app-date-sidebar">
              <span className="app-date-sidebar-header">QUICK RANGE</span>
              <div className="app-date-quick-list">
                {QUICK_RANGES.map(item => (
                  <button
                    key={item.key}
                    type="button"
                    className={`app-date-quick-btn ${tempQuickRange === item.key ? 'active' : ''}`}
                    onClick={() => handleSelectQuickRange(item.key)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Right Column: Inputs & Dual Calendars */}
            <div className="app-date-main">
              {/* Top Inputs: From & To */}
              <div className="app-date-inputs-row">
                <div className="app-date-input-group">
                  <label className="app-date-input-label">From</label>
                  <div className="app-date-input-wrapper">
                    <Calendar size={12} className="app-date-field-icon" />
                    <input name="dateFrom" aria-label="From date"
                      type="text"
                      placeholder="DD/MM/YYYY"
                      value={tempFromInput}
                      onChange={e => handleFromInputChange(e.target.value)}
                    />
                  </div>
                </div>

                <div className="app-date-input-group">
                  <label className="app-date-input-label">To</label>
                  <div className="app-date-input-wrapper">
                    <Calendar size={12} className="app-date-field-icon" />
                    <input name="dateTo" aria-label="To date"
                      type="text"
                      placeholder="DD/MM/YYYY"
                      value={tempToInput}
                      onChange={e => handleToInputChange(e.target.value)}
                    />
                  </div>
                </div>
              </div>

              {/* Dual Calendars */}
              <div className="app-date-calendars-row">
                {/* Left Month Calendar */}
                <div className="app-date-calendar">
                  <div className="app-date-cal-header">
                    <button aria-label="Previous month"
                      type="button"
                      className="app-date-nav-btn"
                      onClick={() =>
                        setCalendarViewDate(
                          prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1)
                        )
                      }
                      title="Previous month"
                    >
                      <ChevronLeft size={14} />
                    </button>
                    <span className="app-date-cal-title">
                      {MONTH_NAMES[leftMonthDate.getMonth()]} {leftMonthDate.getFullYear()}
                    </span>
                    <span style={{width: '20px'}} />
                  </div>

                  <div className="app-date-cal-weekdays">
                    {WEEKDAY_HEADERS.map(w => (
                      <span key={w}>{w}</span>
                    ))}
                  </div>

                  <div className="app-date-cal-days">
                    {leftMonthDays.map((cell, idx) => {
                      if (!cell) {
                        return <div key={`empty-left-${idx}`} className="app-calendar-day-cell is-empty" />;
                      }
                      const isStart = isSameDay(cell.date, tempDateFrom);
                      const isEnd = isSameDay(cell.date, tempDateTo);
                      const isInRange = isBetween(cell.date, tempDateFrom, tempDateTo);
                      const hasBoth = Boolean(tempDateFrom && tempDateTo && !isSameDay(tempDateFrom, tempDateTo));

                      let cellClass = 'app-calendar-day-cell';
                      if (isInRange) cellClass += ' in-range';
                      if (isStart && hasBoth) cellClass += ' range-start';
                      if (isEnd && hasBoth) cellClass += ' range-end';
                      if ((isStart || isEnd) && !hasBoth) cellClass += ' single-selected';

                      return (
                        <div
                          key={cell.day}
                          className={cellClass}
                          onClick={() => handleDayClick(cell.date)}
                        >
                          <button type="button" className="app-calendar-day-btn">
                            {cell.day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Right Month Calendar */}
                <div className="app-date-calendar">
                  <div className="app-date-cal-header">
                    <span style={{width: '20px'}} />
                    <span className="app-date-cal-title">
                      {MONTH_NAMES[rightMonthDate.getMonth()]} {rightMonthDate.getFullYear()}
                    </span>
                    <button aria-label="Next month"
                      type="button"
                      className="app-date-nav-btn"
                      onClick={() =>
                        setCalendarViewDate(
                          prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1)
                        )
                      }
                      title="Next month"
                    >
                      <ChevronRight size={14} />
                    </button>
                  </div>

                  <div className="app-date-cal-weekdays">
                    {WEEKDAY_HEADERS.map(w => (
                      <span key={w}>{w}</span>
                    ))}
                  </div>

                  <div className="app-date-cal-days">
                    {rightMonthDays.map((cell, idx) => {
                      if (!cell) {
                        return <div key={`empty-right-${idx}`} className="app-calendar-day-cell is-empty" />;
                      }
                      const isStart = isSameDay(cell.date, tempDateFrom);
                      const isEnd = isSameDay(cell.date, tempDateTo);
                      const isInRange = isBetween(cell.date, tempDateFrom, tempDateTo);
                      const hasBoth = Boolean(tempDateFrom && tempDateTo && !isSameDay(tempDateFrom, tempDateTo));

                      let cellClass = 'app-calendar-day-cell';
                      if (isInRange) cellClass += ' in-range';
                      if (isStart && hasBoth) cellClass += ' range-start';
                      if (isEnd && hasBoth) cellClass += ' range-end';
                      if ((isStart || isEnd) && !hasBoth) cellClass += ' single-selected';

                      return (
                        <div
                          key={cell.day}
                          className={cellClass}
                          onClick={() => handleDayClick(cell.date)}
                        >
                          <button type="button" className="app-calendar-day-btn">
                            {cell.day}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Popover Footer */}
          <div className="app-date-popover-footer">
            <span className="app-date-footer-info">
              {selectedDaysCount > 0
                ? `${selectedDaysCount} day${selectedDaysCount > 1 ? 's' : ''} selected, ${footerLabel}`
                : footerLabel}
            </span>
            <div className="app-date-footer-actions">
              <button
                type="button"
                className="app-date-cancel-btn"
                onClick={handleCancelDateFilter}
              >
                Cancel
              </button>
              <button
                type="button"
                className="app-date-apply-btn"
                onClick={handleApplyDateFilter}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
