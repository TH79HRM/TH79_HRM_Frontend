import { money } from './format.js';

export const MIN_ADJUSTMENT_REASON_LENGTH = 5;

export const ADJUSTMENT_FIELD_LABELS = {
  actual_work_days: 'Ngày công thực tế',
  overtime_hours: 'Giờ tăng ca (OT)',
  overtime_pay: 'Tiền tăng ca (OT)',
  allowance_total: 'Phụ cấp kỳ này',
  bonus: 'Thưởng',
  other_income: 'Thu nhập khác',
  tax_dependents: 'Số người phụ thuộc',
  social_insurance_employee: 'BHXH NLĐ',
  health_insurance_employee: 'BHYT NLĐ',
  unemployment_insurance_employee: 'BHTN NLĐ',
  personal_income_tax: 'Thuế TNCN',
  advance_deduction: 'Tạm ứng',
  other_deduction: 'Khấu trừ khác'
};

const COUNT_FIELDS = new Set(['actual_work_days', 'overtime_hours', 'tax_dependents']);

export function formatAdjustmentValue(field, value) {
  const num = Number(value ?? 0) || 0;
  if (COUNT_FIELDS.has(field)) return String(num);
  return money(num);
}

export function detectModifiedAdjustmentFields(initialItem = {}, formValues = {}) {
  const changed = [];
  for (const [field, label] of Object.entries(ADJUSTMENT_FIELD_LABELS)) {
    const oldValue = Number(initialItem?.[field] ?? 0) || 0;
    const newValue = Number(formValues?.[field] ?? 0) || 0;
    const diff = field === 'actual_work_days' || field === 'overtime_hours'
      ? Math.abs(oldValue - newValue) > 1e-6
      : Math.round(oldValue) !== Math.round(newValue);
    if (diff) {
      changed.push({ field, label, oldValue, newValue });
    }
  }
  return changed;
}

export function summarizeAdjustmentLogs(item = {}) {
  const logs = Array.isArray(item?.adjustment_logs) ? item.adjustment_logs : [];
  if (logs.length > 0) {
    return logs
      .slice(-5)
      .reverse()
      .map(entry => {
        const label = entry.label || ADJUSTMENT_FIELD_LABELS[entry.field] || entry.field;
        return `${label}: ${formatAdjustmentValue(entry.field, entry.old_value)} → ${formatAdjustmentValue(entry.field, entry.new_value)} (${entry.reason}${entry.actor ? ` · ${entry.actor}` : ''})`;
      })
      .join(' | ');
  }
  const map = item?.adjustment_reasons;
  if (map && typeof map === 'object') {
    return Object.entries(map)
      .map(([field, info]) => `${ADJUSTMENT_FIELD_LABELS[field] || field}: ${info?.reason || ''}`)
      .filter(Boolean)
      .join(' | ');
  }
  return '';
}

const ALLOWED_PROOF_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
const MAX_PROOF_BYTES = 1_500_000;

export function readProofFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) return resolve(null);
    if (!ALLOWED_PROOF_TYPES.has(file.type)) {
      return reject(new Error('Minh chứng chỉ hỗ trợ ảnh PNG, JPG, WEBP hoặc tệp PDF.'));
    }
    if (file.size > MAX_PROOF_BYTES) {
      return reject(new Error('Tệp minh chứng vượt quá dung lượng tối đa 1,5 MB.'));
    }
    const reader = new FileReader();
    reader.onload = () => resolve({ dataUrl: String(reader.result || ''), fileName: file.name || 'minh-chung' });
    reader.onerror = () => reject(new Error('Không thể đọc tệp minh chứng.'));
    reader.readAsDataURL(file);
  });
}
