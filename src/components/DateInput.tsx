import { ChangeEvent, MouseEvent } from 'react';
import { formatDisplayDate } from '../utils/timezone';

export interface DateInputProps {
  value: string;
  onChange: (e: ChangeEvent<HTMLInputElement>) => void;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  id?: string;
  name?: string;
  min?: string;
  max?: string;
  placeholder?: string;
  'aria-label'?: string;
  title?: string;
}

/**
 * Locale-independent date input that ALWAYS displays dates as DD/MM/YYYY (e.g., 30/12/2026)
 * on every browser/OS while keeping the real native HTML5 date picker and YYYY-MM-DD value.
 */
export function DateInput({
  value,
  onChange,
  className = '',
  disabled = false,
  required = false,
  id,
  name,
  min,
  max,
  placeholder = 'DD/MM/YYYY',
  'aria-label': ariaLabel,
  title,
}: DateInputProps) {
  const displayValue = value ? formatDisplayDate(value, '') : '';

  const handleOpenPicker = (e: MouseEvent<HTMLInputElement>) => {
    if (disabled) return;
    try {
      const input = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
      input.showPicker?.();
    } catch {
      // Fallback: native input handles click automatically in unsupported browsers
    }
  };

  // Strip width classes from inner text positioning and keep layout classes on wrapper
  const wrapperClass = `relative flex items-center tabular-nums transition-shadow focus-within:ring-2 focus-within:ring-[#F26722]/30 focus-within:border-[#F26722] ${
    disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
  } ${className}`;

  return (
    <div className={wrapperClass} title={title || displayValue || placeholder}>
      <span
        className={`block truncate whitespace-nowrap select-none pointer-events-none ${
          displayValue ? 'text-current' : 'text-slate-400 font-normal'
        }`}
      >
        {displayValue || placeholder}
      </span>
      <input
        id={id}
        name={name}
        type="date"
        value={value}
        min={min}
        max={max}
        onChange={onChange}
        onClick={handleOpenPicker}
        disabled={disabled}
        required={required}
        aria-label={ariaLabel || placeholder}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer disabled:cursor-not-allowed"
      />
    </div>
  );
}
