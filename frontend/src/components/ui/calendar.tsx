"use client";

import * as React from "react";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";

type CalendarProps = {
  mode: "single";
  selected?: Date;
  onSelect: (date: Date | undefined) => void;
  className?: string;
  captionLayout?: "dropdown" | "buttons";
  minDate?: Date;
  maxDate?: Date;
};

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

function dateKey(date: Date) {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

function toDate(value?: string) {
  if (!value) return undefined;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return undefined;
  const date = new Date(year, month - 1, day);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function toDateString(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function Calendar({
  mode,
  selected,
  onSelect,
  className = "",
  captionLayout = "dropdown",
  minDate,
  maxDate,
}: CalendarProps) {
  const [visibleMonth, setVisibleMonth] = React.useState(
    () => new Date((selected || new Date()).getFullYear(), (selected || new Date()).getMonth(), 1),
  );
  const year = visibleMonth.getFullYear();
  const month = visibleMonth.getMonth();
  const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((firstWeekday + daysInMonth) / 7) * 7 }, (_, index) => {
    const day = index - firstWeekday + 1;
    return day >= 1 && day <= daysInMonth ? new Date(year, month, day) : undefined;
  });
  const today = new Date();
  const currentYear = today.getFullYear();
  const years = Array.from({ length: 81 }, (_, index) => currentYear - 60 + index);

  const isDisabled = (date: Date) =>
    (minDate ? dateKey(date) < dateKey(minDate) : false) ||
    (maxDate ? dateKey(date) > dateKey(maxDate) : false);

  const changeMonth = (offset: number) =>
    setVisibleMonth(new Date(year, month + offset, 1));

  return (
    <div className={`ib-calendar ${className}`} role="group" aria-label="Choose a date">
      <div className="ib-calendar-header">
        <button type="button" className="ib-calendar-nav" onClick={() => changeMonth(-1)} aria-label="Previous month">
          <ChevronLeft size={17} />
        </button>
        {captionLayout === "dropdown" ? (
          <div className="ib-calendar-caption">
            <select aria-label="Month" value={month} onChange={(event) => setVisibleMonth(new Date(year, Number(event.target.value), 1))}>
              {MONTHS.map((name, index) => <option key={name} value={index}>{name}</option>)}
            </select>
            <select aria-label="Year" value={year} onChange={(event) => setVisibleMonth(new Date(Number(event.target.value), month, 1))}>
              {years.map((item) => <option key={item} value={item}>{item}</option>)}
            </select>
          </div>
        ) : (
          <strong>{MONTHS[month]} {year}</strong>
        )}
        <button type="button" className="ib-calendar-nav" onClick={() => changeMonth(1)} aria-label="Next month">
          <ChevronRight size={17} />
        </button>
      </div>

      <div className="ib-calendar-grid ib-calendar-weekdays">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <span key={day}>{day}</span>)}
      </div>
      <div className="ib-calendar-grid ib-calendar-days">
        {cells.map((date, index) => {
          if (!date) return <span key={`empty-${index}`} className="ib-calendar-empty" />;
          const isSelected = Boolean(selected && dateKey(selected) === dateKey(date));
          const isToday = dateKey(today) === dateKey(date);
          const disabled = isDisabled(date);
          return (
            <button
              key={toDateString(date)}
              type="button"
              className={`ib-calendar-day${isSelected ? " is-selected" : ""}${isToday ? " is-today" : ""}`}
              disabled={disabled}
              aria-pressed={isSelected}
              aria-label={date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })}
              onClick={() => onSelect(date)}
            >
              {date.getDate()}
            </button>
          );
        })}
      </div>
      <div className="ib-calendar-footer">
        <button type="button" onClick={() => onSelect(new Date())} disabled={isDisabled(today)}>Today</button>
        {selected && <button type="button" onClick={() => onSelect(undefined)}>Clear</button>}
      </div>
    </div>
  );
}

export type DatePickerProps = {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  className?: string;
  min?: string;
  max?: string;
  disabled?: boolean;
  clearable?: boolean;
  ariaLabel?: string;
  id?: string;
};

export function DatePicker({
  value,
  onChange,
  placeholder = "Select date",
  className = "",
  min,
  max,
  disabled = false,
  clearable = false,
  ariaLabel = "Choose date",
  id,
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  const rootRef = React.useRef<HTMLDivElement>(null);
  const selected = React.useMemo(() => toDate(value), [value]);

  React.useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  const displayValue = selected
    ? selected.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
    : "";

  return (
    <div className={`ib-date-picker ${className}`} ref={rootRef}>
      <button
        id={id}
        type="button"
        className="ib-date-picker-trigger"
        aria-label={ariaLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
      >
        <span className={displayValue ? "" : "is-placeholder"}>{displayValue || placeholder}</span>
        <CalendarDays size={17} />
      </button>
      {clearable && value && !disabled && (
        <button type="button" className="ib-date-picker-clear" aria-label="Clear date" onClick={() => onChange("")}>
          <X size={14} />
        </button>
      )}
      {open && (
        <div className="ib-date-picker-popover" role="dialog" aria-label={ariaLabel}>
          <Calendar
            mode="single"
            selected={selected}
            onSelect={(date) => {
              onChange(date ? toDateString(date) : "");
              setOpen(false);
            }}
            captionLayout="dropdown"
            minDate={toDate(min)}
            maxDate={toDate(max)}
          />
        </div>
      )}
    </div>
  );
}
