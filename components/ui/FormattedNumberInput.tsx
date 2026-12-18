'use client';

import React, { useRef } from 'react';
import {
  formatGroupedNumericString,
  formatTomanInWords,
  normalizeNumericInput,
} from '@/lib/number-format';

interface FormattedNumberInputProps {
  id?: string;
  value: string;
  onChange: (rawNumericValue: string) => void;
  allowDecimal?: boolean;
  showTomanWords?: boolean;
  placeholder?: string;
  className?: string;
  required?: boolean;
  ariaLabel?: string;
}

export default function FormattedNumberInput({
  id,
  value,
  onChange,
  allowDecimal = false,
  showTomanWords = false,
  placeholder,
  className = 'w-full min-h-[42px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 tabular-nums',
  required = false,
  ariaLabel,
}: FormattedNumberInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const displayValue = formatGroupedNumericString(value, allowDecimal);
  const tomanWords = showTomanWords ? formatTomanInWords(value) : '';

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const el = e.target;
    const rawText = el.value;
    const cursorPos = el.selectionStart ?? rawText.length;

    // Count significant numeric/decimal characters before the cursor
    const textBeforeCursor = rawText.slice(0, cursorPos);
    const sigCountBeforeCursor = normalizeNumericInput(
      textBeforeCursor,
      allowDecimal
    ).length;

    const nextRaw = normalizeNumericInput(rawText, allowDecimal);
    onChange(nextRaw);

    const nextFormatted = formatGroupedNumericString(nextRaw, allowDecimal);

    requestAnimationFrame(() => {
      const target = inputRef.current;
      if (!target || document.activeElement !== target) return;
      if (sigCountBeforeCursor === 0) {
        target.setSelectionRange(0, 0);
        return;
      }
      let seen = 0;
      let nextPos = nextFormatted.length;
      for (let i = 0; i < nextFormatted.length; i += 1) {
        if (nextFormatted[i] !== ',') {
          seen += 1;
        }
        if (seen >= sigCountBeforeCursor) {
          nextPos = i + 1;
          break;
        }
      }
      target.setSelectionRange(nextPos, nextPos);
    });
  };

  return (
    <div className="space-y-1">
      <input
        ref={inputRef}
        id={id}
        type="text"
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        dir="ltr"
        value={displayValue}
        onChange={handleChange}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className={className}
        required={required}
      />
      {showTomanWords && tomanWords && (
        <p className="text-[11px] leading-4 text-teal-300/90 pr-0.5">
          {tomanWords}
        </p>
      )}
    </div>
  );
}
