import test from 'node:test';
import assert from 'node:assert/strict';
import { computeMoneyEdit, formatVndDigits, parseVndDigits } from '../src/lib/money.js';
import { foldVietnamese, resolveAccountTypeLabel } from '../src/lib/format.js';
import { detectModifiedAdjustmentFields, summarizeAdjustmentLogs } from '../src/lib/payrollAdjustments.js';

function simulateTyping(sequence, initialValue = 0) {
  let value = initialValue;
  let display = formatVndDigits(value);
  let caret = display.length; // click at end of field (common case after 0)
  for (const ch of sequence) {
    const raw = display.slice(0, caret) + ch + display.slice(caret);
    const res = computeMoneyEdit(raw, caret + ch.length, { allowEmpty: false });
    assert.equal(res.negative, false);
    value = res.value;
    display = res.display;
    caret = res.caret;
  }
  return { value, display, caret };
}

test('formatVndDigits and parseVndDigits preserve exact VND integers including 0', () => {
  assert.equal(parseVndDigits(0), '0');
  assert.equal(parseVndDigits('0'), '0');
  assert.equal(formatVndDigits(0), '0');
  assert.equal(formatVndDigits(120000), '120.000');
  assert.equal(formatVndDigits(1000000), '1.000.000');
  assert.equal(formatVndDigits('1.200.000'), '1.200.000');
  assert.equal(formatVndDigits(12345), '12.345');
  assert.equal(parseVndDigits('1.200.000'), '1200000');
});

test('typing 120000, 1000000, 12345, 0 into field initialized to 0 never teleports caret or alters value', () => {
  const t120k = simulateTyping('120000', 0);
  assert.equal(t120k.value, 120000);
  assert.equal(t120k.display, '120.000');
  assert.equal(t120k.caret, '120.000'.length);

  const t1m = simulateTyping('1000000', 0);
  assert.equal(t1m.value, 1000000);
  assert.equal(t1m.display, '1.000.000');

  const t12345 = simulateTyping('12345', 0);
  assert.equal(t12345.value, 12345);
  assert.equal(t12345.display, '12.345');

  const cleared = computeMoneyEdit('', 0, { allowEmpty: false });
  assert.equal(cleared.value, 0);
  assert.equal(cleared.display, '0');
  assert.equal(cleared.caret, 1);

  // Simulate Backspace-to-empty (raw='') followed by typing '120000' -> '120.000' (not '1.200.000')
  const afterBackspace = computeMoneyEdit('', 0, { allowEmpty: true });
  assert.equal(afterBackspace.value, '');
  assert.equal(afterBackspace.display, '');
  assert.equal(afterBackspace.caret, 0);
  let emptyStartVal = 0;
  let emptyStartDisplay = '';
  let emptyStartCaret = 0;
  for (const ch of '120000') {
    const raw = emptyStartDisplay.slice(0, emptyStartCaret) + ch + emptyStartDisplay.slice(emptyStartCaret);
    const res = computeMoneyEdit(raw, emptyStartCaret + ch.length, { allowEmpty: true });
    emptyStartVal = res.value;
    emptyStartDisplay = res.display;
    emptyStartCaret = res.caret;
  }
  assert.equal(emptyStartVal, 120000);
  assert.equal(emptyStartDisplay, '120.000');
});

test('pasting 1.200.000 and inserting digit in middle keep exact digits and caret position', () => {
  const pasted = computeMoneyEdit('1.200.000', 9, { allowEmpty: false });
  assert.equal(pasted.value, 1200000);
  assert.equal(pasted.display, '1.200.000');
  assert.equal(pasted.caret, 9);

  // Typing "0" after "12" inside "12.000" -> "120.000" (caret after 3rd digit)
  const edited = computeMoneyEdit('120.000', 3, { allowEmpty: false });
  assert.equal(edited.value, 120000);
  assert.equal(edited.display, '120.000');
  assert.equal(edited.caret, 3);
});

test('negative money input is rejected unless allowNegativePreview is enabled', () => {
  const rejected = computeMoneyEdit('-5000', 5, { allowNegativePreview: false });
  assert.equal(rejected.negative, true);
  assert.equal(rejected.value, undefined);

  const preview = computeMoneyEdit('-5000', 5, { allowNegativePreview: true });
  assert.equal(preview.negative, true);
  assert.equal(preview.value, '-5000');
});

test('foldVietnamese normalizes Vietnamese accents and đ/Đ for search', () => {
  assert.equal(foldVietnamese('Nguyễn Minh Huy'), 'nguyen minh huy');
  assert.equal(foldVietnamese('Đặng Thị Phương Thảo'), 'dang thi phuong thao');
  assert.equal(foldVietnamese('  TRẦN VĂN ĐỨC  '), 'tran van duc');
  assert.equal(foldVietnamese(''), '');
});

test('detectModifiedAdjustmentFields and summarizeAdjustmentLogs track manual edits accurately', () => {
  const initial = { actual_work_days: 25, bonus: 0, advance_deduction: 0, other_deduction: 0 };
  assert.equal(detectModifiedAdjustmentFields(initial, { ...initial }).length, 0);

  const changes = detectModifiedAdjustmentFields(initial, { ...initial, bonus: 120000, actual_work_days: 25.5 });
  assert.equal(changes.length, 2);
  assert.deepEqual(changes.map(c => c.field), ['actual_work_days', 'bonus']);

  const summary = summarizeAdjustmentLogs({
    adjustment_logs: [
      { field: 'bonus', label: 'Thưởng', old_value: 0, new_value: 120000, reason: 'Thưởng chuyên cần', actor: 'admin' }
    ]
  });
  assert.match(summary, /Thưởng/);
  assert.match(summary, /120\.000/);
  assert.match(summary, /Thưởng chuyên cần/);
});

test('resolveAccountTypeLabel differentiates Super Admin, Admin, and Nhân viên accounts', () => {
  assert.equal(resolveAccountTypeLabel({ is_super_admin: 1 }), 'Super Admin');
  assert.equal(resolveAccountTypeLabel({ roles: [{ role_code: 'ADMIN', role_name: 'Quản trị' }] }), 'Admin');
  assert.equal(resolveAccountTypeLabel({ roles: [{ role_code: 'EMP', role_name: 'Nhân viên' }] }), 'Nhân viên');
  assert.equal(resolveAccountTypeLabel({}), 'Nhân viên');
});
