import { useLayoutEffect, useRef } from 'react';
import { computeMoneyEdit, formatVndDigits } from '../lib/money';

export default function MoneyInput({
  value,
  onChange,
  onNegative,
  onBlur,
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

  const display = formatVndDigits(value);
  const isNegative = /^[−-]/.test(String(value ?? '').trim());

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
    const res = computeMoneyEdit(e.target.value, e.target.selectionStart, {
      allowEmpty,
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
      onBlur={onBlur}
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
