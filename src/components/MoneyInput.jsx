import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { computeMoneyEdit, formatVndDigits } from '../lib/money';

export default function MoneyInput({
  value,
  onChange,
  onNegative,
  onBlur,
  onFocus,
  suffix = '',
  placeholder = '0',
  allowEmpty = true,
  allowNegativePreview = false,
  emptyValue = '',
  disabled = false,
  className = '',
  ...props
}) {
  const inputRef = useRef(null);
  const pendingCaret = useRef(null);
  const [clearedEmpty, setClearedEmpty] = useState(false);

  const formatted = formatVndDigits(value);
  const display = clearedEmpty && (value === emptyValue || formatted === '0' || formatted === '') ? '' : formatted;
  const isNegative = /^[−-]/.test(String(value ?? '').trim());

  useEffect(() => {
    if (formatted !== '0' && formatted !== '') setClearedEmpty(false);
  }, [formatted]);

  useLayoutEffect(() => {
    if (pendingCaret.current === null) return;
    const el = inputRef.current;
    const pos = pendingCaret.current;
    pendingCaret.current = null;
    if (el && document.activeElement === el) {
      el.setSelectionRange(pos, pos);
    }
  });

  const handleChange = e => {
    const raw = e.target.value;
    // Allow clearing to an empty visual state while editing even when emptyValue is 0,
    // so Backspace -> type "120000" yields "120.000" instead of "1.200.000".
    if (raw === '' && (allowEmpty || emptyValue === 0)) {
      setClearedEmpty(true);
      pendingCaret.current = 0;
      onChange(emptyValue);
      return;
    }
    setClearedEmpty(false);
    const res = computeMoneyEdit(raw, e.target.selectionStart, {
      allowEmpty: allowEmpty || emptyValue === 0,
      allowNegativePreview
    });
    if (res.negative) {
      onNegative?.();
      if (allowNegativePreview) {
        pendingCaret.current = res.caret;
        onChange(res.value);
      }
      return;
    }
    pendingCaret.current = res.caret;
    const nextVal = res.value === '' ? emptyValue : res.value;
    onChange(nextVal);
  };

  const handleFocus = e => {
    const el = e.currentTarget;
    if (el.value === '0') {
      requestAnimationFrame(() => {
        if (document.activeElement === el && el.value === '0') {
          el.setSelectionRange(0, 1);
        }
      });
    }
    onFocus?.(e);
  };

  const handleMouseUp = e => {
    const el = e.currentTarget;
    if (el.value === '0' && el.selectionStart === 0 && el.selectionEnd === 0) {
      e.preventDefault();
      el.setSelectionRange(0, 1);
    }
  };

  const handleBlur = e => {
    setClearedEmpty(false);
    onBlur?.(e);
  };

  const inputEl = (
    <input
      {...props}
      ref={inputRef}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      disabled={disabled}
      placeholder={placeholder}
      aria-invalid={isNegative || props['aria-invalid'] || undefined}
      className={className}
      value={display}
      onChange={handleChange}
      onFocus={handleFocus}
      onMouseUp={handleMouseUp}
      onBlur={handleBlur}
    />
  );

  if (suffix) {
    return (
      <span className="payroll-currency-entry">
        {inputEl}
        <span aria-hidden="true">{suffix}</span>
      </span>
    );
  }

  if (allowNegativePreview && isNegative) {
    return (
      <div className="money-input-wrap" style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
        {inputEl}
        <small role="alert" style={{ color: 'var(--red,#d74358)', fontSize: 11, fontWeight: 600 }}>
          Không được nhập số âm.
        </small>
      </div>
    );
  }

  return inputEl;
}
