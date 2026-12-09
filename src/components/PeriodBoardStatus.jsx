import { AlertTriangle, CheckCircle2, Lock, Unlock } from 'lucide-react';

const TONES = {
  open: { bg: '#ecfdf5', border: '#6ee7b7', color: '#065f46', Icon: CheckCircle2, word: 'Đang mở' },
  reopened: { bg: '#fffbeb', border: '#fcd34d', color: '#92400e', Icon: Unlock, word: 'Đang mở lại' },
  locked: { bg: '#f1f5f9', border: '#94a3b8', color: '#1e293b', Icon: Lock, word: 'Đã khóa' },
  none: { bg: '#f8fafc', border: '#cbd5e1', color: '#334155', Icon: AlertTriangle, word: 'Chưa tạo' }
};

const STATUS_LABEL = {
  draft: 'Nháp',
  attendance_locked: 'Đã chốt công',
  calculated: 'Đã tính lương',
  approved: 'Đã duyệt',
  paid: 'Đã chi trả',
  closed: 'Đã đóng kỳ'
};

function Pill({ state, label }) {
  const t = TONES[state] || TONES.none;
  const Icon = t.Icon;
  return (
    <span
      style={{
        display: 'inline-flex', alignItems: 'center', gap: 6, padding: '6px 12px', borderRadius: 999,
        background: t.bg, border: `1px solid ${t.border}`, color: t.color, fontWeight: 600, fontSize: 13
      }}
    >
      <Icon size={15} aria-hidden="true" /> {label}
    </span>
  );
}

/** Hiển thị rõ trạng thái Bảng công và Bảng lương (mở / mở lại / đã khóa) của một tháng. */
export default function PeriodBoardStatus({ board }) {
  if (!board || !board.attendance_board_label) return null;
  const when = board.last_unlocked_at ? new Date(board.last_unlocked_at).toLocaleString('vi-VN') : '';
  return (
    <div role="status" aria-label="Trạng thái bảng công và bảng lương" style={{ margin: '0 0 12px' }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <Pill state={board.attendance_board_status} label={board.attendance_board_label} />
        <Pill state={board.payroll_board_status} label={board.payroll_board_label} />
      </div>
      {board.is_reopened && (
        <p style={{ margin: '8px 0 0', color: '#92400e', fontSize: 13 }}>
          <strong>Kỳ lương được mở lại</strong>
          {board.reopened_from_status ? ` (từ "${STATUS_LABEL[board.reopened_from_status] || board.reopened_from_status}", lần ${board.reopen_count})` : ''}
          {board.last_unlocked_by ? ` bởi ${board.last_unlocked_by}` : ''}
          {when ? ` lúc ${when}` : ''}
          {board.last_unlock_reason ? ` — Lý do: ${board.last_unlock_reason}` : ''}
        </p>
      )}
    </div>
  );
}
