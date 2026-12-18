'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';
import {
  formatJalaliDate,
  getJalaliWeekday,
  getTehranIsoDate,
  isoDateToJalali,
  JALALI_MONTH_NAMES,
  jalaliMonthLength,
  jalaliToIsoDate,
  PERSIAN_WEEKDAYS_SHORT,
  toPersianDigits,
} from '@/lib/jalali';

interface JalaliDatePickerProps {
  value: string;
  onChange: (isoDate: string) => void;
  label?: string;
  placeholder?: string;
  allowClear?: boolean;
  id?: string;
}

interface PopoverCoords {
  top: number;
  left: number;
}

const POPOVER_WIDTH = 288; // w-72
const POPOVER_EST_HEIGHT = 318;

export default function JalaliDatePicker({
  value,
  onChange,
  label,
  placeholder = 'انتخاب تاریخ شمسی',
  allowClear = false,
  id,
}: JalaliDatePickerProps) {
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<PopoverCoords>({ top: 0, left: 0 });
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const todayIso = useMemo(() => getTehranIsoDate(), []);
  const activeJalali = useMemo(
    () => isoDateToJalali(value || todayIso),
    [value, todayIso]
  );

  const [viewYear, setViewYear] = useState(activeJalali.jy);
  const [viewMonth, setViewMonth] = useState(activeJalali.jm);

  const computeCoords = useCallback((): PopoverCoords => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return { top: 80, left: 16 };

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(POPOVER_WIDTH, vw - 24);

    // Align right edge with trigger right edge in RTL, clamped inside viewport
    let left = rect.right - width;
    if (left < 12) left = 12;
    if (left + width > vw - 12) left = Math.max(12, vw - width - 12);

    // Open downward if room, otherwise flip upward (and clamp to viewport)
    const spaceBelow = vh - rect.bottom - 12;
    const spaceAbove = rect.top - 12;
    let top: number;
    if (spaceBelow >= POPOVER_EST_HEIGHT || spaceBelow >= spaceAbove) {
      top = Math.min(rect.bottom + 8, Math.max(12, vh - POPOVER_EST_HEIGHT - 12));
    } else {
      top = Math.max(12, rect.top - POPOVER_EST_HEIGHT - 8);
    }

    return { top, left };
  }, []);

  useEffect(() => {
    if (!open) return;

    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      if (
        containerRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleReposition() {
      setCoords(computeCoords());
    }

    document.addEventListener('mousedown', handleOutside);
    window.addEventListener('scroll', handleReposition, true);
    window.addEventListener('resize', handleReposition);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('scroll', handleReposition, true);
      window.removeEventListener('resize', handleReposition);
    };
  }, [open, computeCoords]);

  const daysInMonth = jalaliMonthLength(viewYear, viewMonth);
  const startWeekday = getJalaliWeekday(viewYear, viewMonth, 1);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewMonth(12);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewMonth(1);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const handleSelectDay = (day: number) => {
    const iso = jalaliToIsoDate(viewYear, viewMonth, day);
    onChange(iso);
    setOpen(false);
  };

  const todayJ = isoDateToJalali(todayIso);

  return (
    <div ref={containerRef} className="relative w-full">
      {label && (
        <label htmlFor={id} className="block text-xs font-medium text-slate-300 mb-1.5">
          {label}
        </label>
      )}
      <div className="relative flex items-center">
        <button
          ref={triggerRef}
          id={id}
          type="button"
          onClick={() => {
            if (!open) {
              const base = isoDateToJalali(value || todayIso);
              setViewYear(base.jy);
              setViewMonth(base.jm);
              setCoords(computeCoords());
            }
            setOpen((o) => !o);
          }}
          className="w-full min-h-[42px] flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 hover:border-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 transition-colors"
        >
          <span className={`tabular-nums ${value ? 'text-slate-100' : 'text-slate-500'}`}>
            {value ? formatJalaliDate(value) : placeholder}
          </span>
          <Calendar className="w-4 h-4 text-slate-400 shrink-0" />
        </button>
        {allowClear && value && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="پاک کردن تاریخ"
            className="mr-1.5 p-2 rounded-lg border border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={popoverRef}
            dir="rtl"
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[100] w-72 max-w-[calc(100vw-24px)] rounded-xl border border-slate-700 bg-slate-900 p-3 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-slate-800">
              <button
                type="button"
                onClick={prevMonth}
                aria-label="ماه قبل"
                className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <span>{JALALI_MONTH_NAMES[viewMonth - 1]}</span>
                <select
                  aria-label="انتخاب سال شمسی"
                  value={viewYear}
                  onChange={(e) => setViewYear(Number(e.target.value))}
                  className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 text-xs font-medium text-slate-100 tabular-nums"
                >
                  {Array.from({ length: 21 }, (_, idx) => todayJ.jy - 10 + idx).map((yr) => (
                    <option key={yr} value={yr}>
                      {toPersianDigits(yr)}
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="button"
                onClick={nextMonth}
                aria-label="ماه بعد"
                className="p-1.5 rounded-md hover:bg-slate-800 text-slate-300"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-7 gap-1 text-center text-[11px] font-medium text-slate-400 mb-1">
              {PERSIAN_WEEKDAYS_SHORT.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            <div className="grid grid-cols-7 gap-1 text-center">
              {Array.from({ length: startWeekday }).map((_, idx) => (
                <div key={`empty-${idx}`} />
              ))}
              {Array.from({ length: daysInMonth }, (_, idx) => idx + 1).map((day) => {
                const iso = jalaliToIsoDate(viewYear, viewMonth, day);
                const isSelected = value === iso;
                const isToday = todayIso === iso;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => handleSelectDay(day)}
                    className={`h-8 w-8 mx-auto flex items-center justify-center rounded-md text-xs tabular-nums transition-colors ${
                      isSelected
                        ? 'bg-teal-600 text-white font-semibold'
                        : isToday
                        ? 'border border-teal-400 text-teal-300 font-semibold hover:bg-teal-950'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    {toPersianDigits(day)}
                  </button>
                );
              })}
            </div>

            <div className="mt-2 pt-2 border-t border-slate-800 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  onChange(todayIso);
                  setOpen(false);
                }}
                className="text-xs font-medium text-teal-400 hover:text-teal-300 px-2 py-1 rounded hover:bg-teal-950/60"
              >
                امروز ({formatJalaliDate(todayIso)})
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-xs text-slate-400 hover:text-slate-200 px-2 py-1"
              >
                بستن
              </button>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
