export function parseVndDigits(value) {
  if (value === null || value === undefined || value === '') return '';
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || value < 0) return '';
    return String(Math.round(value));
  }
  const str = String(value).trim();
  if (!str) return '';
  const rawDigits = str.replace(/\D/g, '');
  if (!rawDigits) return '';
  return rawDigits.replace(/^0+(?=\d)/, '');
}

export function formatVndDigits(value) {
  const str = String(value ?? '').trim();
  if (/^[−-]/.test(str)) {
    const digits = str.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
    return digits ? `-${digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}` : '-';
  }
  const digits = parseVndDigits(value);
  if (!digits) return '';
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function positionAfterDigits(formatted, digitCount) {
  if (digitCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    if (/\d/.test(formatted[i])) seen++;
    if (seen === digitCount) return i + 1;
  }
  return formatted.length;
}

/**
 * Compute next integer VND value, display string, and exact caret index
 * synchronously without requestAnimationFrame races or leading-zero caret jumps.
 */
export function computeMoneyEdit(rawInput, caretPos, { allowEmpty = true, allowNegativePreview = false } = {}) {
  const raw = String(rawInput ?? '');
  const trimmed = raw.trim();
  if (/^[−-]/.test(trimmed) || (!allowNegativePreview && /[-−]/.test(raw))) {
    if (allowNegativePreview) {
      const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '');
      const display = digits ? `-${digits}` : '-';
      return {
        negative: true,
        value: display,
        display,
        caret: display.length
      };
    }
    return { negative: true };
  }

  const safeCaret = Math.max(0, Math.min(raw.length, caretPos ?? raw.length));
  const rawDigitsBefore = raw.slice(0, safeCaret).replace(/\D/g, '').length;
  const rawAllDigits = raw.replace(/\D/g, '');

  if (!rawAllDigits) {
    return {
      negative: false,
      value: allowEmpty ? '' : 0,
      display: allowEmpty ? '' : '0',
      caret: allowEmpty ? 0 : 1
    };
  }

  const cleanDigits = rawAllDigits.replace(/^0+(?=\d)/, '');
  const strippedLeadingZeros = rawAllDigits.length - cleanDigits.length;
  const adjustedDigitsBefore = Math.max(0, rawDigitsBefore - strippedLeadingZeros);
  const formatted = cleanDigits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const nextCaret = positionAfterDigits(formatted, adjustedDigitsBefore);

  return {
    negative: false,
    value: Number(cleanDigits),
    display: formatted,
    caret: nextCaret
  };
}
