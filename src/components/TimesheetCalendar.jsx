import { DEFAULT_STANDARD_WORK_DAYS } from '../lib/format';

export default function TimesheetCalendar({ row, month, year, daysInMonth, standardWorkDays = DEFAULT_STANDARD_WORK_DAYS, calendarWorkDays = null, onSelectDay }) {
  if (!row) return null;
  const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7; // 0 = Mon
  const cells = [];
  for (let i = 0; i < firstWeekday; i++) cells.push(null);
  for (let d = 1; d <= daysInMonth; d++) cells.push(d);

  return <div className="ts-cal-wrap">
    <div className="ts-cal-summary">
      <span>Công làm: <strong>{row.present_days}</strong></span>
      <span>Nghỉ có phép: <strong>{row.paid_leave_days}</strong></span>
      {row.unpaid_leave_days > 0 && <span>Nghỉ không phép (không hưởng lương): <strong>{row.unpaid_leave_days}</strong></span>}
      <span>Nghỉ lễ: <strong>{row.holiday_days}</strong></span>
      <span>Đi muộn: <strong>{row.late_count} lần</strong></span>
      <span>OT: <strong>{row.overtime_hours}h</strong></span>
      <span>Tổng tính lương: <strong>{row.payable_work_days}/{standardWorkDays} ngày</strong></span>
      {calendarWorkDays !== null && calendarWorkDays !== undefined && Math.abs(Number(calendarWorkDays) - Number(standardWorkDays)) > 1e-6 && (
        <span style={{ color: '#b45309' }}>Công lịch tháng: <strong>{calendarWorkDays} ngày</strong> (cấu hình: {standardWorkDays} ngày)</span>
      )}
    </div>

    <div className="ts-cal-weekdays">
      {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map(w => <div key={w}>{w}</div>)}
    </div>

    <div className="ts-cal-grid">
      {cells.map((d, idx) => {
        if (!d) return <div key={`empty-${idx}`} className="ts-cal-day empty" />;
        const c = row.days?.[d] || {};
        const missingOut = Boolean(c.check_in && !c.check_out);
        const cls = c.type === 'weekend' ? 'ts-wk'
          : c.type === 'holiday' ? 'ts-hol'
          : c.type === 'paid_leave' ? 'ts-leave'
          : c.type === 'unpaid_leave' ? 'ts-unpaid'
          : c.type === 'late' || c.type === 'late_and_early' ? 'ts-late'
          : c.type === 'present' || c.type === 'early_leave' ? 'ts-ok'
          : 'ts-empty';
        const statusText = c.type === 'weekend' ? 'Cuối tuần'
          : c.type === 'holiday' ? 'Nghỉ lễ'
          : c.type === 'paid_leave' ? (c.label || 'Nghỉ có phép')
          : c.type === 'unpaid_leave' ? (c.label || 'Nghỉ không phép (không hưởng lương)')
          : c.check_in ? `${c.check_in} - ${c.check_out || 'Chưa ra'}`
          : (c.label || 'Chưa có công');
        const interactive = typeof onSelectDay === 'function' && c.type !== 'weekend';
        return <div
          key={d}
          className={`ts-cal-day ${cls} ${missingOut ? 'ts-missing-out' : ''} ${interactive ? 'is-clickable' : ''}`}
          role={interactive ? 'button' : undefined}
          tabIndex={interactive ? 0 : undefined}
          title={interactive ? `${statusText} — Bấm để gửi giải trình công` : statusText}
          onClick={interactive ? () => onSelectDay(d, c) : undefined}
          onKeyDown={interactive ? e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectDay(d, c);
            }
          } : undefined}
        >
          <div className="ts-cal-num">{d}{c.unit ? <em>{c.unit} công</em> : c.type === 'unpaid_leave' ? <em>0 công</em> : null}</div>
          <small>{statusText}</small>
        </div>;
      })}
    </div>

    <div className="ts-cal-legend">
      <span><i className="ts-ok" /> Đúng giờ</span>
      <span><i className="ts-late" /> Đi muộn / về sớm</span>
      <span><i className="ts-leave" /> Nghỉ phép</span>
      <span><i className="ts-unpaid" /> Nghỉ không phép (không hưởng lương)</span>
      <span><i className="ts-hol" /> Nghỉ lễ</span>
      <span><i className="ts-wk" /> Cuối tuần</span>
      <span><i className="ts-missing-out" /> Thiếu giờ ra</span>
    </div>
  </div>;
}
