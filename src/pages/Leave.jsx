import { useEffect, useMemo, useState } from 'react';
import { BookOpen, CalendarOff, Check, Clock, History, Info, Pencil, Plus, RefreshCw, Search, Settings2, ShieldCheck, Sparkles, Trash2, Undo2, X } from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Empty, Loading, Modal, PageHeader, StatCard, Toast } from '../components/ui';
import { fmtDate } from '../lib/format';
import { useAuth } from '../hooks/useAuth';
import { isValidDate, isValidNumber } from '../lib/validation';

const LEDGER_TYPE_LABELS = {
  accrual: 'Tích lũy phép năm',
  usage: 'Sử dụng phép',
  cancellation_refund: 'Hoàn phép (hủy đơn)',
  carryover_in: 'Chuyển phép năm trước',
  carryover_out: 'Kết chuyển cuối năm',
  carryover_extension: 'HR gia hạn phép tồn',
  year_end_payout: 'HR chốt trả tiền',
  year_end_forfeit: 'HR hủy phép tồn',
  manual_adjustment: 'HR điều chỉnh thủ công'
};

export default function Leave() {
  const { has, user } = useAuth();
  const canApprove = has('attendance.manage') || has('employee.update');
  const [tab, setTab] = useState('requests');
  const [requests, setRequests] = useState(null);
  const [types, setTypes] = useState([]);
  const [balance, setBalance] = useState(null);
  const [policy, setPolicy] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [query, setQuery] = useState('');
  const [filterEmployee, setFilterEmployee] = useState('');
  const [filterKind, setFilterKind] = useState('');
  const [filterStatus, setFilterStatus] = useState('');
  const [openModal, setOpenModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [historyItem, setHistoryItem] = useState(null);
  const [showPolicyDetail, setShowPolicyDetail] = useState(false);
  const [ledgerYear, setLedgerYear] = useState(() => new Date().getFullYear());
  const [ledgerRows, setLedgerRows] = useState([]);
  const [yearEndReviews, setYearEndReviews] = useState([]);
  const [evalFromYear, setEvalFromYear] = useState(() => new Date().getFullYear() - 1);
  const [resolveTarget, setResolveTarget] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = (message, tone = 'success') => setToast({ message, tone, key: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const activeEmployeeId = filterEmployee || user?.employee_id || '';

  const loadBalance = async empId => {
    const q = empId ? `?employee_id=${encodeURIComponent(empId)}` : '';
    const balRes = await api(`/leave/balance${q}`);
    setBalance(balRes);
    if (balRes?.policy) setPolicy(balRes.policy);
  };

  const loadLedger = async (empId = activeEmployeeId, yr = ledgerYear) => {
    if (!empId) {
      setLedgerRows([]);
      return;
    }
    const res = await api(`/leave/ledger?employee_id=${encodeURIComponent(empId)}&year=${encodeURIComponent(yr)}`);
    setLedgerRows(res.items || []);
  };

  const loadYearEndReviews = async () => {
    if (!canApprove) return;
    const res = await api('/leave/year-end-reviews').catch(() => ({ items: [] }));
    setYearEndReviews(res.items || []);
  };

  const load = async () => {
    const [reqRes, typeRes, polRes] = await Promise.all([
      api('/leave/requests'),
      api('/leave/types'),
      api('/leave/policy').catch(() => ({ policy: null }))
    ]);
    setRequests(reqRes.items || []);
    setTypes(typeRes.items || []);
    if (polRes?.policy) setPolicy(polRes.policy);
    await loadBalance(filterEmployee || user?.employee_id || '');
    if (canApprove) {
      api('/employees?limit=200').then(r => setEmployees((r.items || []).filter(e => ['active', 'probation'].includes(e.employment_status)))).catch(() => {});
      await loadYearEndReviews();
    }
  };

  useEffect(() => {
    load().catch(e => notify(e.message, 'error'));
  }, []);

  useEffect(() => {
    loadBalance(activeEmployeeId).catch(() => {});
    if (tab === 'ledger') {
      loadLedger(activeEmployeeId, ledgerYear).catch(() => {});
    }
  }, [filterEmployee, user?.employee_id, tab, ledgerYear]);

  const shown = useMemo(() => {
    const list = requests || [];
    const q = query.trim().toLowerCase();
    return list.filter(r => {
      if (filterKind && r.request_kind !== filterKind) return false;
      if (filterStatus && r.status !== filterStatus) return false;
      if (filterEmployee && String(r.employee_id) !== String(filterEmployee)) return false;
      if (!q) return true;
      return `${r.employee_name || ''} ${r.employee_code || ''} ${r.leave_name || ''} ${r.reason || ''}`.toLowerCase().includes(q);
    });
  }, [requests, query, filterKind, filterStatus, filterEmployee]);

  if (!requests) return <Loading />;

  const review = async (r, status) => {
    let review_note = null;
    if (status === 'approved' && r.is_advance_leave) {
      review_note = window.prompt('Đơn này vượt quỹ phép hiện có (ứng phép âm). Nhập lý do duyệt ứng phép (tối thiểu 5 ký tự):');
      if (review_note === null) return;
      if (String(review_note).trim().length < 5) {
        notify('Lý do duyệt ứng phép âm phải có ít nhất 5 ký tự.', 'error');
        return;
      }
    }
    try {
      await api(`/leave/requests/${r.id}/review`, { method: 'POST', body: JSON.stringify({ status, review_note }) });
      notify(status !== 'approved' ? 'Đã từ chối đơn.' : r.request_kind === 'overtime' ? 'Đã duyệt đơn tăng ca (OT) và ghi nhận vào bảng chấm công.' : 'Đã duyệt đơn nghỉ phép và ghi nhận vào sổ cái phép & bảng chấm công.');
      await load();
      if (tab === 'ledger') await loadLedger();
    } catch (e) { notify(e.message, 'error'); }
  };

  const cancelApproved = async r => {
    const reason = window.prompt(`Nhập lý do hủy đơn đã duyệt #${r.id} (${r.leave_name}):`, 'Hủy đơn theo yêu cầu');
    if (reason === null) return;
    try {
      await api(`/leave/requests/${r.id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
      notify('Đã hủy đơn và hoàn lại số ngày phép vào sổ cái.');
      await load();
      if (tab === 'ledger') await loadLedger();
    } catch (e) { notify(e.message, 'error'); }
  };

  const removeRequest = async r => {
    if (!window.confirm(`Xóa đơn ${r.leave_name} của ${r.employee_name || 'nhân viên'}?`)) return;
    try {
      await api(`/leave/requests/${r.id}`, { method: 'DELETE' });
      notify('Đã xóa đơn và cập nhật lại sổ cái & dữ liệu chấm công.');
      await load();
      if (tab === 'ledger') await loadLedger();
    } catch (e) { notify(e.message, 'error'); }
  };

  const evaluateYearEnd = async () => {
    try {
      const res = await api('/leave/year-end-reviews/evaluate', {
        method: 'POST',
        body: JSON.stringify({ from_year: Number(evalFromYear) })
      });
      notify(res.message || 'Đã tổng hợp phép tồn cuối năm.');
      await loadYearEndReviews();
    } catch (e) { notify(e.message, 'error'); }
  };

  const selectedEmp = employees.find(e => String(e.id) === String(filterEmployee));
  const scopeRequests = selectedEmp ? requests.filter(r => String(r.employee_id) === String(selectedEmp.id)) : requests;
  const pendingCount = scopeRequests.filter(r => r.status === 'pending').length;
  const approvedOt = scopeRequests.filter(r => r.request_kind === 'overtime' && r.status === 'approved').reduce((s, r) => s + Number(r.hours || 0), 0);
  const pendingYearEndCount = yearEndReviews.filter(r => r.status === 'Chờ HR xử lý').length;

  const hasPersonalQuota = Boolean(selectedEmp || user?.employee_id);
  const quotaLabel = selectedEmp
    ? `Quỹ phép · ${selectedEmp.full_name}`
    : canApprove
      ? (user?.employee_id ? 'Quỹ phép của bạn (Admin · chưa lọc NV)' : 'Quỹ phép theo nhân viên')
      : 'Quỹ phép năm của bạn';
  const quotaValue = !hasPersonalQuota
    ? 'Chưa chọn NV'
    : balance?.is_probation
      ? '0 ngày (Thử việc)'
      : `${balance?.remaining_annual ?? policy?.annual_entitlement_days ?? 12}/${balance?.annual_quota ?? policy?.annual_entitlement_days ?? 12} ngày`;
  const quotaDetail = !hasPersonalQuota
    ? 'Chọn nhân viên ở bộ lọc bên dưới để xem quỹ phép & sổ cái'
    : balance?.is_probation
      ? 'Thử việc: 0 ngày phép năm (nghỉ tính không hưởng lương)'
      : selectedEmp
        ? `Đã dùng ${balance?.used_annual ?? 0} ngày · Chờ duyệt: ${balance?.pending_annual ?? 0} ngày`
        : canApprove
          ? `Cá nhân bạn · Đã dùng ${balance?.used_annual ?? 0} ngày (lọc theo NV để xem nhân sự khác)`
          : `Đã dùng ${balance?.used_annual ?? 0} ngày · Thâm niên +${balance?.seniority_bonus ?? 0} ngày`;
  const scopeTag = selectedEmp ? selectedEmp.full_name : (canApprove ? 'Toàn công ty' : 'Của bạn');

  const activePolicy = policy || {};
  const entitlementDays = activePolicy.annual_entitlement_days ?? 12;
  const accrualLabel = activePolicy.accrual_mode === 'upfront' ? 'Cấp đủ từ đầu năm' : 'Tích lũy theo tháng';
  const carryoverLabel = activePolicy.allow_carryover === false
    ? 'Không chuyển phép'
    : (activePolicy.max_carryover_days !== null && activePolicy.max_carryover_days !== undefined
      ? `Tối đa ${activePolicy.max_carryover_days} ngày`
      : 'Không giới hạn');
  const expiryLabel = activePolicy.carryover_expiry_month_day
    ? `Hết hạn ngày ${activePolicy.carryover_expiry_month_day}`
    : 'Không hết hạn';

  return <>
    {toast && <Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

    <PageHeader
      title="Quản lý nghỉ phép & làm thêm giờ (OT)"
      subtitle="Theo dõi quỹ phép năm từ sổ cái bất biến, cấu hình chính sách phép, xử lý phép tồn cuối năm và phê duyệt đồng bộ chấm công."
      actions={<button className="btn primary" onClick={() => setOpenModal(true)}><Plus size={16} /> Tạo đơn mới</button>}
    />

    <div className="stats-grid four">
      <StatCard
        icon={CalendarOff}
        label={quotaLabel}
        value={quotaValue}
        detail={quotaDetail}
        tone={!hasPersonalQuota ? 'blue' : (balance?.is_probation ? 'amber' : 'green')}
      />
      <StatCard
        icon={Clock}
        label={canApprove && !selectedEmp ? 'Chờ duyệt · Toàn công ty' : 'Đơn chờ duyệt'}
        value={pendingCount}
        detail={`${scopeTag} · Nghỉ phép & OT`}
        tone="amber"
      />
      <StatCard
        icon={Sparkles}
        label={canApprove && !selectedEmp ? 'OT đã duyệt · Công ty' : 'Giờ OT đã duyệt'}
        value={`${approvedOt} giờ`}
        detail={`${scopeTag} · Tự động cộng khi tính lương`}
        tone="violet"
      />
      <StatCard
        icon={CalendarOff}
        label={canApprove && !selectedEmp ? 'Tổng đơn · Toàn công ty' : 'Tổng số đơn'}
        value={scopeRequests.length}
        detail={`${shown.length} đơn đang hiển thị`}
        tone="blue"
      />
    </div>

    <div
      className="payroll-policy-note"
      style={{ margin: '0 0 14px', padding: '9px 13px', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px 12px' }}
    >
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flex: '1 1 280px', minWidth: 0 }}>
        <Info size={16} style={{ flex: 'none' }} />
        <span>
          Chính sách hiện hành: <strong>{entitlementDays} ngày/năm</strong> (+1 ngày/5 năm thâm niên) · {accrualLabel} · Chuyển phép: {carryoverLabel} ({expiryLabel}) · Ứng phép âm: <strong>{activePolicy.allow_advance ? 'Cho phép (cần duyệt & lý do)' : 'Chặn vượt quỹ'}</strong>.
        </span>
      </span>
      <button
        type="button"
        className="link-btn"
        style={{ fontSize: 12, whiteSpace: 'nowrap' }}
        onClick={() => setShowPolicyDetail(v => !v)}
      >
        {showPolicyDetail ? 'Thu gọn' : 'Chi tiết quy định'}
      </button>
      {showPolicyDetail && (
        <div style={{ width: '100%', paddingTop: 6, borderTop: '1px dashed var(--border)', fontSize: 12, color: 'var(--muted)' }}>
          Theo Bộ luật Lao động 2019 (Điều 113, 114, 115) &amp; Khoản 2 Điều 66 Nghị định 145/2020/NĐ-CP: Tháng làm việc không trọn tháng chỉ tính 1 tháng hưởng phép khi (ngày làm việc + ngày nghỉ có lương) ≥ 50% số ngày làm việc bình thường của tháng. Nghỉ ốm/thai sản (BHXH), nghỉ việc riêng Điều 115 và nghỉ không hưởng lương không trừ quỹ phép năm. Nhân viên thử việc có 0 ngày phép năm.
        </div>
      )}
    </div>

    <div className="attendance-tabs" role="tablist" aria-label="Phân hệ nghỉ phép" style={{ marginBottom: 14 }}>
      <button type="button" role="tab" aria-selected={tab === 'requests'} className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>
        <CalendarOff size={16} /> Đơn nghỉ phép &amp; OT
      </button>
      <button type="button" role="tab" aria-selected={tab === 'ledger'} className={tab === 'ledger' ? 'active' : ''} onClick={() => setTab('ledger')}>
        <BookOpen size={16} /> Sổ cái phép năm
      </button>
      {canApprove && <button type="button" role="tab" aria-selected={tab === 'policy'} className={tab === 'policy' ? 'active' : ''} onClick={() => setTab('policy')}>
        <Settings2 size={16} /> Chính sách nghỉ phép
      </button>}
      {canApprove && <button type="button" role="tab" aria-selected={tab === 'yearEnd'} className={tab === 'yearEnd' ? 'active' : ''} onClick={() => setTab('yearEnd')}>
        <ShieldCheck size={16} /> Phép tồn cuối năm {pendingYearEndCount > 0 && <em className="tab-pill">{pendingYearEndCount}</em>}
      </button>}
    </div>

    {tab === 'requests' && <section className="card">
      <div className="filters leave-filters">
        <label className="search-box">
          <Search size={16} />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Tìm tên nhân viên, mã NV, lý do..." />
        </label>
        {canApprove && <select value={filterEmployee} onChange={e => setFilterEmployee(e.target.value)}>
          <option value="">Tất cả nhân viên</option>
          {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.employee_code} · {emp.full_name}</option>)}
        </select>}
        <select value={filterKind} onChange={e => setFilterKind(e.target.value)}>
          <option value="">Tất cả loại đơn</option>
          <option value="leave">Đơn xin nghỉ phép</option>
          <option value="overtime">Đăng ký tăng ca (OT)</option>
        </select>
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="pending">Chờ duyệt</option>
          <option value="approved">Đã duyệt</option>
          <option value="rejected">Từ chối</option>
          <option value="cancelled">Đã hủy</option>
        </select>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th>Loại đơn</th>
              <th>Thời gian</th>
              <th>Số ngày / Giờ</th>
              <th>Lý do</th>
              <th>Trạng thái</th>
              <th className="actions-col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(r => <tr key={r.id}>
              <td><strong>{r.employee_name || `NV #${r.employee_id}`}</strong><small className="block">{r.employee_code} · {r.branch_name || 'Chưa phân chi nhánh'}</small></td>
              <td>
                <strong>{r.leave_name}</strong>
                <small className="block">
                  {r.request_kind === 'overtime'
                    ? 'Tăng ca OT'
                    : (Number(r.paid_days) > 0 && Number(r.unpaid_days) > 0)
                      ? `Tách ${r.paid_days} ngày có lương · ${r.unpaid_days} ngày không hưởng lương`
                      : ['SICK', 'MATERNITY'].includes(r.leave_code)
                        ? 'Chế độ BHXH (không trả lương công ty)'
                        : (Number(r.is_paid) === 1 ? 'Nghỉ có phép (hưởng lương)' : 'Nghỉ không hưởng lương')}
                </small>
              </td>
              <td>{fmtDate(r.start_date)}{r.end_date && r.end_date !== r.start_date ? ` → ${fmtDate(r.end_date)}` : ''}</td>
              <td><strong>{r.request_kind === 'overtime' ? `${r.hours} giờ` : `${r.total_days} ngày`}</strong></td>
              <td>{r.reason}</td>
              <td>
                <Badge value={r.status} />
                {r.status === 'approved' && (r.reviewed_by_name || r.reviewed_at) && (
                  <small className="block leave-review-meta">
                    Duyệt bởi <strong>{r.reviewed_by_name || 'Quản trị'}</strong>{r.reviewed_at ? ` · ${new Date(r.reviewed_at).toLocaleString('vi-VN')}` : ''}
                  </small>
                )}
                {r.status === 'rejected' && (r.reviewed_by_name || r.reviewed_at) && (
                  <small className="block leave-review-meta">
                    Từ chối bởi <strong>{r.reviewed_by_name || 'Quản trị'}</strong>{r.reviewed_at ? ` · ${new Date(r.reviewed_at).toLocaleString('vi-VN')}` : ''}
                  </small>
                )}
                {r.status === 'cancelled' && (r.cancelled_by || r.cancelled_at) && (
                  <small className="block leave-review-meta">
                    Hủy bởi <strong>{r.cancelled_by || 'Hệ thống'}</strong>{r.cancelled_at ? ` · ${new Date(r.cancelled_at).toLocaleString('vi-VN')}` : ''}
                  </small>
                )}
                {r.review_note && <small className="block leave-review-note">Ghi chú: {r.review_note}</small>}
              </td>
              <td>
                <div className="row-actions">
                  <button type="button" className="icon-button small" title="Xem chi tiết & lịch sử duyệt" aria-label="Xem lịch sử duyệt" onClick={() => setHistoryItem(r)}><History size={15} /></button>
                  {r.status === 'pending' && canApprove && <>
                    <button type="button" className="icon-btn success" title="Duyệt đơn" onClick={() => review(r, 'approved')}><Check size={16} /></button>
                    <button type="button" className="icon-btn danger" title="Từ chối đơn" onClick={() => review(r, 'rejected')}><X size={16} /></button>
                  </>}
                  {r.status === 'pending' && (canApprove || Number(r.employee_id) === Number(user?.employee_id)) && (
                    <button type="button" className="icon-button small" title="Sửa đơn" onClick={() => { setEditing(r); setOpenModal(true); }}><Pencil size={15} /></button>
                  )}
                  {r.status === 'approved' && (canApprove || Number(r.employee_id) === Number(user?.employee_id)) && (
                    <button type="button" className="icon-button small" title="Hủy đơn & hoàn phép" onClick={() => cancelApproved(r)}><Undo2 size={15} /></button>
                  )}
                  {(canApprove || (r.status === 'pending' && Number(r.employee_id) === Number(user?.employee_id))) && (
                    <button type="button" className="icon-button small danger-icon" title="Xóa đơn" onClick={() => removeRequest(r)}><Trash2 size={15} /></button>
                  )}
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
        {!shown.length && <Empty title="Chưa có đơn nghỉ phép hoặc tăng ca" detail="Thử đổi bộ lọc hoặc bấm Tạo đơn mới." />}
      </div>
    </section>}

    {tab === 'ledger' && <LedgerPanel
      canApprove={canApprove}
      employees={employees}
      employeeId={activeEmployeeId}
      onChangeEmployee={val => setFilterEmployee(val)}
      year={ledgerYear}
      onChangeYear={val => setLedgerYear(val)}
      balance={balance}
      rows={ledgerRows}
      onReload={async () => { await loadBalance(activeEmployeeId); await loadLedger(activeEmployeeId, ledgerYear); }}
      notify={notify}
    />}

    {tab === 'policy' && canApprove && <PolicyConfigPanel
      policy={activePolicy}
      onSaved={async () => { notify('Đã lưu chính sách nghỉ phép.'); await load(); }}
      notify={notify}
    />}

    {tab === 'yearEnd' && canApprove && <section className="card">
      <div className="card-head">
        <div>
          <h3>Kiểm tra &amp; xử lý phép tồn cuối năm</h3>
          <p>Các ngày phép vượt trần chuyển tiếp hoặc quá hạn KHÔNG bị tự động xóa; HR chủ động chọn Trả tiền, Gia hạn hoặc Hủy kèm lý do bắt buộc.</p>
        </div>
        <div className="page-actions">
          <select value={evalFromYear} onChange={e => setEvalFromYear(Number(e.target.value))}>
            {[new Date().getFullYear() - 2, new Date().getFullYear() - 1, new Date().getFullYear()].map(y => (
              <option key={y} value={y}>Chốt năm {y} → {y + 1}</option>
            ))}
          </select>
          <button type="button" className="btn primary small" onClick={evaluateYearEnd}><RefreshCw size={14} /> Tổng hợp phép tồn</button>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th>Kỳ chuyển</th>
              <th>Phép tồn</th>
              <th>Đã chuyển</th>
              <th>Chờ HR xử lý</th>
              <th>Lý do</th>
              <th>Trạng thái</th>
              <th className="actions-col">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {yearEndReviews.map(rev => <tr key={rev.id}>
              <td><strong>{rev.employee_name || `NV #${rev.employee_id}`}</strong><small className="block">{rev.employee_code}</small></td>
              <td>{rev.from_year} → {rev.to_year}</td>
              <td>{rev.unused_days} ngày</td>
              <td>{rev.carried_days} ngày</td>
              <td><strong>{rev.pending_days} ngày</strong></td>
              <td>
                {rev.trigger_reason === 'exceeded_cap' ? 'Vượt trần chuyển phép'
                  : rev.trigger_reason === 'expired' ? 'Quá hạn sử dụng phép chuyển tiếp'
                    : rev.trigger_reason === 'carryover_disabled' ? 'Chính sách không cho chuyển phép'
                      : rev.trigger_reason}
              </td>
              <td><Badge value={rev.status === 'Chờ HR xử lý' ? 'pending' : 'approved'} /> <small className="block">{rev.status}{rev.action ? ` · ${rev.action}` : ''}</small></td>
              <td>
                {rev.status === 'Chờ HR xử lý'
                  ? <button type="button" className="btn primary small" onClick={() => setResolveTarget(rev)}>Xử lý</button>
                  : <small style={{ color: 'var(--muted)' }}>{rev.resolve_reason || 'Đã xử lý'}</small>}
              </td>
            </tr>)}
          </tbody>
        </table>
        {!yearEndReviews.length && <Empty title="Chưa có hồ sơ phép tồn chờ HR xử lý" detail="Bấm Tổng hợp phép tồn để rà soát số dư cuối năm." />}
      </div>
    </section>}

    <Modal open={Boolean(historyItem)} onClose={() => setHistoryItem(null)} title={historyItem ? `Lịch sử đơn #${historyItem.id} · ${historyItem.employee_name || ''}` : 'Lịch sử đơn'}>
      {historyItem && <LeaveHistoryDetail item={historyItem} />}
    </Modal>

    <Modal open={openModal} onClose={() => { setOpenModal(false); setEditing(null); }} title={editing ? `Chỉnh sửa đơn #${editing.id}` : 'Tạo đơn nghỉ phép / tăng ca'}>
      <LeaveOrOtForm
        types={types}
        employees={employees}
        initial={editing}
        canChooseEmployee={canApprove && !editing}
        defaultEmployeeId={filterEmployee || user?.employee_id}
        done={async msg => { setOpenModal(false); setEditing(null); notify(msg); await load(); }}
      />
    </Modal>

    <Modal open={Boolean(resolveTarget)} onClose={() => setResolveTarget(null)} title={resolveTarget ? `Xử lý phép tồn — ${resolveTarget.employee_name || `NV #${resolveTarget.employee_id}`}` : ''}>
      {resolveTarget && <ResolveYearEndForm
        review={resolveTarget}
        onCancel={() => setResolveTarget(null)}
        done={async msg => {
          setResolveTarget(null);
          notify(msg);
          await loadYearEndReviews();
          if (tab === 'ledger') await loadLedger();
        }}
      />}
    </Modal>
  </>;
}

function LeaveHistoryDetail({ item }) {
  const fmtDt = v => v ? new Date(v).toLocaleString('vi-VN') : '—';
  const steps = [
    {
      tone: 'neutral',
      title: 'Tạo đơn',
      time: fmtDt(item.created_at),
      detail: `${item.employee_name || `NV #${item.employee_id}`} gửi ${item.leave_name} (${item.request_kind === 'overtime' ? `${item.hours} giờ` : `${item.total_days} ngày`}, ${fmtDate(item.start_date)}${item.end_date && item.end_date !== item.start_date ? ` → ${fmtDate(item.end_date)}` : ''}). Lý do: ${item.reason || '—'}`
    }
  ];
  if (item.reviewed_at || ['approved', 'rejected'].includes(item.status)) {
    steps.push({
      tone: item.status === 'rejected' ? 'danger' : 'success',
      title: item.status === 'rejected' ? 'Từ chối đơn' : 'Phê duyệt đơn',
      time: fmtDt(item.reviewed_at),
      detail: `Người xử lý: ${item.reviewed_by_name || 'Quản trị'}${item.review_note ? ` · Ghi chú: ${item.review_note}` : ''}`
    });
  }
  if (item.status === 'cancelled' || item.cancelled_at) {
    steps.push({
      tone: 'warning',
      title: 'Hủy đơn',
      time: fmtDt(item.cancelled_at),
      detail: `Người hủy: ${item.cancelled_by || 'Hệ thống'}${item.cancel_reason ? ` · Lý do: ${item.cancel_reason}` : ''}`
    });
  }
  return <div className="leave-history-modal">
    <div className="leave-history-summary">
      <div><span>Loại đơn</span><strong>{item.leave_name}</strong></div>
      <div><span>Trạng thái hiện tại</span><Badge value={item.status} /></div>
      <div><span>Thời gian</span><strong>{fmtDate(item.start_date)}{item.end_date && item.end_date !== item.start_date ? ` → ${fmtDate(item.end_date)}` : ''}</strong></div>
      <div><span>Số lượng</span><strong>{item.request_kind === 'overtime' ? `${item.hours} giờ OT` : `${item.total_days} ngày`}</strong></div>
    </div>
    <ol className="leave-timeline">
      {steps.map((s, idx) => <li key={idx} className={`lt-step tone-${s.tone}`}>
        <div className="lt-head"><strong>{s.title}</strong><small>{s.time}</small></div>
        <p>{s.detail}</p>
      </li>)}
    </ol>
  </div>;
}

function PolicyConfigPanel({ policy, onSaved, notify }) {
  const [f, setF] = useState({
    annual_entitlement_days: policy?.annual_entitlement_days ?? 12,
    accrual_mode: policy?.accrual_mode || 'monthly',
    allow_carryover: policy?.allow_carryover !== undefined ? Boolean(policy.allow_carryover) : true,
    max_carryover_days: policy?.max_carryover_days ?? '',
    carryover_expiry_month_day: policy?.carryover_expiry_month_day ?? '',
    allow_advance: Boolean(policy?.allow_advance)
  });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setF({
      annual_entitlement_days: policy?.annual_entitlement_days ?? 12,
      accrual_mode: policy?.accrual_mode || 'monthly',
      allow_carryover: policy?.allow_carryover !== undefined ? Boolean(policy.allow_carryover) : true,
      max_carryover_days: policy?.max_carryover_days ?? '',
      carryover_expiry_month_day: policy?.carryover_expiry_month_day ?? '',
      allow_advance: Boolean(policy?.allow_advance)
    });
  }, [policy]);

  const submit = async e => {
    e.preventDefault();
    setBusy(true);
    try {
      await api('/leave/policy', {
        method: 'PUT',
        body: JSON.stringify({
          annual_entitlement_days: Number(f.annual_entitlement_days),
          accrual_mode: f.accrual_mode,
          allow_carryover: Boolean(f.allow_carryover),
          max_carryover_days: f.max_carryover_days === '' ? null : Number(f.max_carryover_days),
          carryover_expiry_month_day: String(f.carryover_expiry_month_day || '').trim() || null,
          allow_advance: Boolean(f.allow_advance)
        })
      });
      await onSaved();
    } catch (ex) {
      notify(ex.message || 'Không thể lưu chính sách nghỉ phép.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return <section className="card leave-policy-card">
    <div className="card-head">
      <div>
        <h3>Cấu hình chính sách nghỉ phép công ty</h3>
        <p>Mọi thay đổi được lưu vào nhật ký hệ thống và áp dụng thống nhất trên toàn bộ sổ cái phép năm.</p>
      </div>
    </div>
    <form className="leave-policy-form" onSubmit={submit}>
      <div className="leave-policy-section">
        <div className="leave-policy-section-head">
          <h4>1. Quyền phép năm &amp; Cách tích lũy</h4>
          <p>Áp dụng theo Điều 113–114 Bộ luật Lao động 2019 (tự động +1 ngày cho mỗi 5 năm thâm niên).</p>
        </div>
        <div className="leave-policy-grid">
          <label className="lp-field">
            <span className="lp-label">Số ngày phép năm tiêu chuẩn</span>
            <select value={f.annual_entitlement_days} onChange={e => setF({ ...f, annual_entitlement_days: Number(e.target.value) })}>
              <option value={12}>12 ngày/năm — Điều kiện bình thường</option>
              <option value={14}>14 ngày/năm — Nặng nhọc, độc hại</option>
              <option value={16}>16 ngày/năm — Đặc biệt nặng nhọc, độc hại</option>
            </select>
            <small className="lp-hint">Nhân viên thử việc mặc định 0 ngày phép năm.</small>
          </label>
          <label className="lp-field">
            <span className="lp-label">Chế độ tích lũy trong năm</span>
            <select value={f.accrual_mode} onChange={e => setF({ ...f, accrual_mode: e.target.value })}>
              <option value="monthly">Tích lũy theo tháng (+1 ngày/tháng)</option>
              <option value="upfront">Cấp đủ phép từ đầu năm</option>
            </select>
            <small className="lp-hint">Cộng dần mỗi tháng hoặc cấp trọn quỹ vào ngày 01/01.</small>
          </label>
        </div>
      </div>

      <div className="leave-policy-section">
        <div className="leave-policy-section-head">
          <h4>2. Chuyển phép sang năm sau &amp; Ứng phép âm</h4>
          <p>Kiểm soát phép tồn cuối năm và giới hạn số dư khi nhân viên xin nghỉ vượt quỹ.</p>
        </div>
        <div className="lp-switch-list">
          <label className={`lp-switch-card ${f.allow_carryover ? 'is-on' : ''}`}>
            <span className="lp-switch-copy">
              <strong>Cho phép chuyển phép chưa nghỉ sang năm sau</strong>
              <small>Ngày phép vượt trần hoặc quá hạn sẽ không bị tự xóa mà chuyển vào danh sách &quot;Phép tồn cuối năm&quot; chờ HR quyết định.</small>
            </span>
            <span className="lp-switch-control">
              <span className={`lp-switch-state ${f.allow_carryover ? 'on' : 'off'}`}>{f.allow_carryover ? 'Đang bật' : 'Đang tắt'}</span>
              <input type="checkbox" checked={Boolean(f.allow_carryover)} onChange={e => setF({ ...f, allow_carryover: e.target.checked })} />
            </span>
          </label>

          {f.allow_carryover && <div className="leave-policy-grid lp-sub-grid">
            <label className="lp-field">
              <span className="lp-label">Giới hạn số ngày chuyển tối đa</span>
              <input
                type="number"
                min="0"
                max="60"
                step="0.5"
                placeholder="Không giới hạn"
                value={f.max_carryover_days}
                onChange={e => setF({ ...f, max_carryover_days: e.target.value })}
              />
              <small className="lp-hint">Để trống nếu không giới hạn số ngày chuyển tiếp.</small>
            </label>
            <label className="lp-field">
              <span className="lp-label">Hạn sử dụng phép chuyển tiếp</span>
              <input
                type="text"
                placeholder="VD: 03-31 (hết ngày 31/03)"
                value={f.carryover_expiry_month_day}
                onChange={e => setF({ ...f, carryover_expiry_month_day: e.target.value })}
              />
              <small className="lp-hint">Định dạng Tháng-Ngày (MM-DD). Để trống nếu không hết hạn.</small>
            </label>
          </div>}

          <label className={`lp-switch-card ${f.allow_advance ? 'is-on' : ''}`}>
            <span className="lp-switch-copy">
              <strong>Cho phép ứng phép âm</strong>
              <small>Khi tắt, số dư phép không được âm. Khi bật, người duyệt bắt buộc nhập lý do mỗi khi duyệt đơn vượt quỹ.</small>
            </span>
            <span className="lp-switch-control">
              <span className={`lp-switch-state ${f.allow_advance ? 'on' : 'off'}`}>{f.allow_advance ? 'Đang bật' : 'Đang tắt'}</span>
              <input type="checkbox" checked={Boolean(f.allow_advance)} onChange={e => setF({ ...f, allow_advance: e.target.checked })} />
            </span>
          </label>
        </div>
      </div>

      <div className="leave-policy-footer">
        <span className="lp-hint">Thay đổi có hiệu lực ngay cho các lần tính phép và duyệt đơn kế tiếp.</span>
        <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Đang lưu...' : 'Lưu chính sách nghỉ phép'}</button>
      </div>
    </form>
  </section>;
}

function LedgerPanel({ canApprove, employees, employeeId, onChangeEmployee, year, onChangeYear, balance, rows, onReload, notify }) {
  const [delta, setDelta] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const submitAdjust = async e => {
    e.preventDefault();
    if (!employeeId) { notify('Vui lòng chọn nhân viên.', 'error'); return; }
    setBusy(true);
    try {
      await api('/leave/ledger/adjust', {
        method: 'POST',
        body: JSON.stringify({ employee_id: Number(employeeId), year: Number(year), delta: Number(delta), reason })
      });
      setDelta('');
      setReason('');
      notify('Đã ghi nhận bút toán điều chỉnh vào sổ cái phép.');
      await onReload();
    } catch (ex) {
      notify(ex.message || 'Không thể điều chỉnh sổ cái.', 'error');
    } finally {
      setBusy(false);
    }
  };

  return <section className="card">
    <div className="card-head">
      <div>
        <h3>Sổ cái phép năm (Ledger bất biến)</h3>
        <p>Mọi khoản tích lũy, sử dụng, chuyển phép, hoàn phép do hủy đơn hoặc điều chỉnh đều là dòng bất biến (ngày · người thực hiện · lý do · biến động).</p>
      </div>
      <div className="page-actions">
        {canApprove && <select value={employeeId} onChange={e => onChangeEmployee(e.target.value)}>
          <option value="">-- Chọn nhân viên --</option>
          {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.employee_code} · {emp.full_name}</option>)}
        </select>}
        <select value={year} onChange={e => onChangeYear(Number(e.target.value))}>
          {[year - 1, year, year + 1].map(y => <option key={y} value={y}>Năm {y}</option>)}
        </select>
      </div>
    </div>

    {employeeId && balance && <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12, fontSize: 13 }}>
      <span className="badge neutral">Tổng cấp/tích lũy: <strong>{balance.annual_quota}</strong></span>
      <span className="badge warning">Đã dùng: <strong>{balance.used_annual}</strong></span>
      <span className="badge info">Đang chờ duyệt: <strong>{balance.pending_annual ?? 0}</strong></span>
      <span className="badge success">Còn lại: <strong>{balance.remaining_annual}</strong></span>
    </div>}

    {canApprove && employeeId && <form onSubmit={submitAdjust} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 14, alignItems: 'center' }}>
      <input type="number" step="0.5" placeholder="Số ngày (+/-)" value={delta} onChange={e => setDelta(e.target.value)} style={{ width: 140 }} required />
      <input type="text" placeholder="Lý do điều chỉnh thủ công (≥ 5 ký tự)..." value={reason} onChange={e => setReason(e.target.value)} style={{ flex: '1 1 260px' }} required />
      <button type="submit" className="btn ghost small" disabled={busy}>{busy ? 'Đang ghi...' : 'Ghi điều chỉnh sổ cái'}</button>
    </form>}

    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Ngày</th>
            <th>Loại bút toán</th>
            <th>Biến động</th>
            <th>Người thực hiện</th>
            <th>Lý do</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => <tr key={row.id || `${row.date}-${row.entry_type}-${row.delta}`}>
            <td>{fmtDate(row.date)}</td>
            <td><strong>{LEDGER_TYPE_LABELS[row.entry_type] || row.entry_type}</strong></td>
            <td><strong style={{ color: Number(row.delta) >= 0 ? 'var(--green)' : 'var(--red)' }}>{Number(row.delta) > 0 ? `+${row.delta}` : row.delta} ngày</strong></td>
            <td>{row.actor || 'system'}</td>
            <td>{row.reason}</td>
          </tr>)}
        </tbody>
      </table>
      {!rows.length && <Empty title={employeeId ? 'Chưa có bút toán sổ cái cho năm này' : 'Chưa chọn nhân viên'} detail={!employeeId ? 'Chọn nhân viên để xem lịch sử sổ cái phép năm.' : undefined} />}
    </div>
  </section>;
}

function ResolveYearEndForm({ review, onCancel, done }) {
  const [action, setAction] = useState('Trả tiền');
  const [reason, setReason] = useState('');
  const [extendedUntil, setExtendedUntil] = useState(`${review.to_year}-06-30`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const submit = async e => {
    e.preventDefault();
    setErr('');
    if (String(reason || '').trim().length < 5) {
      setErr('Vui lòng nhập lý do xử lý (tối thiểu 5 ký tự).');
      return;
    }
    setBusy(true);
    try {
      await api(`/leave/year-end-reviews/${review.id}/resolve`, {
        method: 'POST',
        body: JSON.stringify({
          action,
          reason: String(reason).trim(),
          extended_until: action === 'Gia hạn' ? extendedUntil : null
        })
      });
      await done(`Đã xử lý ${review.pending_days} ngày phép tồn (${action}).`);
    } catch (ex) {
      setErr(ex.message || 'Không thể xử lý bản ghi phép tồn.');
    } finally {
      setBusy(false);
    }
  };

  return <form className="form-stack" onSubmit={submit}>
    {err && <div className="form-error">{err}</div>}
    <div style={{ fontSize: 13, background: 'var(--surface2)', padding: 10, borderRadius: 8 }}>
      <div><strong>{review.employee_name}</strong> ({review.employee_code}) · {review.from_year} → {review.to_year}</div>
      <div>Số ngày chờ HR xử lý: <strong>{review.pending_days} ngày</strong></div>
    </div>
    <label>
      <span>Phương án xử lý của HR</span>
      <select value={action} onChange={e => setAction(e.target.value)}>
        <option value="Trả tiền">Trả tiền phép tồn</option>
        <option value="Gia hạn">Gia hạn thời gian sử dụng</option>
        <option value="Hủy">Hủy số ngày phép tồn</option>
      </select>
    </label>
    {action === 'Gia hạn' && <label>
      <span>Gia hạn đến ngày</span>
      <input type="date" required value={extendedUntil} onChange={e => setExtendedUntil(e.target.value)} />
    </label>}
    <label>
      <span>Lý do xử lý (bắt buộc, ≥ 5 ký tự)</span>
      <textarea rows={3} required minLength={5} value={reason} onChange={e => setReason(e.target.value)} placeholder="VD: Chi trả phép tồn cuối năm theo quy chế công ty..." />
    </label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Đóng</button>
      <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Đang lưu...' : 'Xác nhận xử lý'}</button>
    </div>
  </form>;
}

function LeaveOrOtForm({ types, employees, initial, canChooseEmployee, defaultEmployeeId, done }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    employee_id: initial?.employee_id || defaultEmployeeId || employees[0]?.id || '',
    request_kind: initial?.request_kind || 'leave',
    leave_type_id: initial?.leave_type_id || types[0]?.id || 1,
    start_date: initial?.start_date ? String(initial.start_date).slice(0, 10) : today,
    end_date: initial?.end_date ? String(initial.end_date).slice(0, 10) : today,
    hours: initial?.hours || 2,
    reason: initial?.reason || ''
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [empBalance, setEmpBalance] = useState(null);

  useEffect(() => {
    if (!f.employee_id) { setEmpBalance(null); return; }
    api(`/leave/balance?employee_id=${encodeURIComponent(f.employee_id)}`)
      .then(setEmpBalance)
      .catch(() => setEmpBalance(null));
  }, [f.employee_id]);

  const submit = async e => {
    e.preventDefault();
    setErr('');
    if (!isValidDate(f.start_date) || !isValidDate(f.request_kind === 'overtime' ? f.start_date : f.end_date)) {
      setErr('Ngày bắt đầu hoặc ngày kết thúc không hợp lệ.');
      return;
    }
    if (f.start_date < today) {
      setErr('Không thể tạo hoặc sửa đơn cho ngày trong quá khứ.');
      return;
    }
    if (f.request_kind === 'leave' && f.end_date < f.start_date) {
      setErr('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
      return;
    }
    if (f.request_kind === 'overtime' && (!isValidNumber(f.hours, { min: 0.5, max: 12 }) || Number(f.hours) * 2 % 1 !== 0)) {
      setErr('Số giờ OT phải từ 0,5 đến 12 giờ và theo bước 0,5 giờ.');
      return;
    }
    if (String(f.reason || '').trim().length < 3) {
      setErr('Lý do phải có ít nhất 3 ký tự.');
      return;
    }
    setBusy(true);
    try {
      if (initial?.id) {
        await api(`/leave/requests/${initial.id}`, { method: 'PUT', body: JSON.stringify(f) });
        done('Đã cập nhật đơn thành công.');
      } else {
        await api('/leave/requests', { method: 'POST', body: JSON.stringify(f) });
        done(f.request_kind === 'overtime' ? 'Đã gửi đăng ký tăng ca (OT).' : 'Đã gửi đơn xin nghỉ phép.');
      }
    } catch (ex) {
      setErr(ex.message);
    } finally {
      setBusy(false);
    }
  };

  function calcApproxWorkingDays(start, end) {
    if (!start || !end || end < start) return 0;
    let total = 0;
    const cur = new Date(`${start}T00:00:00Z`);
    const last = new Date(`${end}T00:00:00Z`);
    for (let guard = 0; cur <= last && guard < 400; guard++) {
      const dow = cur.getUTCDay();
      if (dow >= 1 && dow <= 5) total += 1;
      else if (dow === 6) total += 0.5;
      cur.setUTCDate(cur.getUTCDate() + 1);
    }
    return total;
  }

  const selectedType = types.find(t => String(t.id) === String(f.leave_type_id));
  const approxReqDays = f.request_kind === 'leave' ? calcApproxWorkingDays(f.start_date, f.end_date) : 0;
  const availableAnnual = Number(empBalance?.available_annual ?? empBalance?.remaining_annual ?? 0);
  const exceedsAnnual = Boolean(
    f.request_kind === 'leave' &&
    empBalance &&
    !empBalance.is_probation &&
    selectedType?.leave_code === 'ANNUAL' &&
    approxReqDays > availableAnnual
  );

  return <form className="form-stack" onSubmit={submit}>
    {err && <div className="form-error">{err}</div>}
    {canChooseEmployee && <label>
      <span>Nhân viên</span>
      <select required value={f.employee_id} onChange={e => setF({ ...f, employee_id: e.target.value })}>
        <option value="">-- Chọn nhân viên --</option>
        {employees.map(emp => <option key={emp.id} value={emp.id}>{emp.employee_code} · {emp.full_name}</option>)}
      </select>
    </label>}
    <label>
      <span>Loại yêu cầu</span>
      <select value={f.request_kind} onChange={e => setF({ ...f, request_kind: e.target.value })}>
        <option value="leave">Đơn xin nghỉ phép</option>
        <option value="overtime">Đăng ký làm thêm giờ (OT)</option>
      </select>
    </label>
    {f.request_kind === 'leave' && empBalance && <div className={`leave-form-hint ${empBalance.is_probation || exceedsAnnual ? 'warn' : 'info'}`}>
      {empBalance.is_probation
        ? <>Nhân viên đang <b>thử việc</b>: có 0 ngày phép năm; nghỉ vắng mặt tính <b>không hưởng lương</b> (Nghỉ ốm &amp; Thai sản theo chế độ BHXH; việc riêng Điều 115 vẫn hưởng lương).</>
        : <>Quỹ phép năm khả dụng: <b>{availableAnnual}/{empBalance.annual_quota} ngày</b>{exceedsAnnual ? (empBalance.allow_advance ? <> · Dự kiến <b>{approxReqDays}</b> ngày vượt quỹ (chính sách cho phép <b>ứng phép âm</b>, yêu cầu người duyệt ghi lý do).</> : <> · Dự kiến <b>{approxReqDays}</b> ngày vượt quỹ khả dụng — hệ thống sẽ <b>chặn đơn phép năm</b> khi ứng phép âm đang tắt; vui lòng chọn <b>Nghỉ không hưởng lương</b> hoặc giảm số ngày.</>) : null}</>}
    </div>}
    {f.request_kind === 'leave' && <label>
      <span>Loại nghỉ phép</span>
      <select value={f.leave_type_id} onChange={e => setF({ ...f, leave_type_id: e.target.value })}>
        {types.map(t => {
          const note = ['MATERNITY', 'SICK'].includes(t.leave_code)
            ? 'Chế độ BHXH · Không trừ phép năm'
            : ['MARRIAGE', 'CHILD_MARRIAGE', 'BEREAVEMENT'].includes(t.leave_code)
              ? 'Có lương (Điều 115) · Không trừ phép năm'
              : t.leave_code === 'ANNUAL'
                ? (empBalance?.is_probation ? 'Thử việc · Không hưởng lương' : 'Có lương · Trừ phép năm')
                : (Number(t.is_paid) === 1 ? 'Có lương' : 'Nghỉ không phép (không hưởng lương)');
          return <option key={t.id} value={t.id}>{t.leave_name} ({note})</option>;
        })}
      </select>
    </label>}
    <div className="two-col">
      <label>{f.request_kind === 'overtime' ? 'Ngày tăng ca' : 'Từ ngày'}<input type="date" min={today} required value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value, end_date: f.request_kind === 'overtime' ? e.target.value : (f.end_date < e.target.value ? e.target.value : f.end_date) })} /></label>
      {f.request_kind === 'leave'
        ? <label>Đến ngày<input type="date" min={f.start_date || today} required value={f.end_date} onChange={e => setF({ ...f, end_date: e.target.value })} /></label>
        : <label>Số giờ tăng ca<input type="number" min="0.5" max="12" step="0.5" required value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></label>}
    </div>
    <label>Lý do / Nội dung công việc<textarea required rows={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="Nhập lý do nghỉ hoặc đầu việc OT..." /></label>
    <button className="btn primary" disabled={busy}>{busy ? 'Đang lưu...' : (initial ? 'Lưu thay đổi' : 'Gửi đơn')}</button>
  </form>;
}
