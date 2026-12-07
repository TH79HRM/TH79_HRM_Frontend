import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle, Briefcase, Building2, CalendarCheck2, CalendarDays, CalendarOff, CheckCircle2,
  Clock3, CreditCard, Download, Edit3, ExternalLink, FileText, IdCard, KeyRound,
  Landmark, Mail, MapPin, MessageSquareWarning, Phone, Plus, QrCode, Send,
  ShieldCheck, Trash2, Upload, UserPlus, UserRound, Users, WalletCards
} from 'lucide-react';
import { api, apiUrl, qs } from '../lib/api';
import { Badge, Empty, Loading, Modal, PageHeader, Toast } from '../components/ui';
import { DEFAULT_STANDARD_WORK_DAYS, entityId, fmtDate, initials, money } from '../lib/format';
import EmployeeBadgeCard from '../components/EmployeeBadgeCard';
import TimesheetCalendar from '../components/TimesheetCalendar';
import PayslipModal from '../components/PayslipModal';
import { attendanceStatusLabel, methodLabel } from '../lib/biometrics';
import { isValidDate, isValidEmail, isValidNumber, isValidPhone, isValidTime } from '../lib/validation';
import { useAuth } from '../hooks/useAuth';

const fields = [
  ['phone', 'Số điện thoại'],
  ['email', 'Email'],
  ['current_address', 'Nơi ở hiện tại'],
  ['permanent_address', 'Địa chỉ thường trú'],
  ['professional_qualification', 'Trình độ chuyên môn']
];

const FIELD_LABELS = {
  phone: 'Số điện thoại',
  email: 'Email',
  current_address: 'Nơi ở hiện tại',
  permanent_address: 'Địa chỉ thường trú',
  professional_qualification: 'Trình độ chuyên môn',
  dependent_registration: 'Đăng ký người phụ thuộc'
};

const DEPENDENT_RELATIONSHIPS = [
  'Con đẻ / Con nuôi',
  'Vợ / Chồng',
  'Cha / Mẹ',
  'Khác'
];

const MAX_PROOF_BYTES = 1.5 * 1024 * 1024;
const VN_WEEKDAY_FMT = new Intl.DateTimeFormat('vi-VN', { weekday: 'long' });
const VN_DATE_FMT = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });

function localIsoDate(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatClock(date) {
  return [
    String(date.getHours()).padStart(2, '0'),
    String(date.getMinutes()).padStart(2, '0'),
    String(date.getSeconds()).padStart(2, '0')
  ].join(':');
}

function formatWorkedHours(hours) {
  const n = Number(hours || 0);
  if (!Number.isFinite(n) || n <= 0) return '0';
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}

function feedbackBadgeMeta(status) {
  if (status === 'confirmed') return { label: 'Đã xác nhận', tone: 'success' };
  if (status === 'disputed') return { label: 'Đang khiếu nại', tone: 'danger' };
  if (status === 'resolved') return { label: 'Đã giải quyết', tone: 'success' };
  return { label: 'Chờ xác nhận', tone: 'warning' };
}

export default function SelfService() {
  const { has } = useAuth();
  const canLinkUsers = has('user.manage') || has('organization.view');
  const now = new Date();
  const [tab, setTab] = useState('overview');
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [year, setYear] = useState(now.getFullYear());
  const [d, setD] = useState(null);
  const [att, setAtt] = useState(null);
  const [payslips, setPayslips] = useState([]);
  const [payslipCompany, setPayslipCompany] = useState(null);
  const [leaveTypes, setLeaveTypes] = useState([]);
  const [leaveReqs, setLeaveReqs] = useState([]);
  const [openProfileReq, setOpenProfileReq] = useState(false);
  const [openDependent, setOpenDependent] = useState(false);
  const [openBadge, setOpenBadge] = useState(false);
  const [openLeave, setOpenLeave] = useState(false);
  const [openAdj, setOpenAdj] = useState(false);
  const [adjPrefill, setAdjPrefill] = useState(null);
  const [selectedPayslip, setSelectedPayslip] = useState(null);
  const [disputePayslip, setDisputePayslip] = useState(null);
  const [busyPayslipId, setBusyPayslipId] = useState(null);
  const [busyCancelReqId, setBusyCancelReqId] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = (message, tone = 'success') => setToast({ message, tone, key: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const load = async (m = month, y = year) => {
    const me = await api('/self-service/me').catch(e => ({ error: e.message }));
    setD(me);
    if (!me.error) {
      const [a, p, lt, lr] = await Promise.all([
        api(`/attendance/my${qs({ month: m, year: y })}`).catch(() => null),
        api('/payroll/my').catch(() => ({ items: [] })),
        api('/leave/types').catch(() => ({ items: [] })),
        api('/leave/requests').catch(() => ({ items: [] }))
      ]);
      setAtt(a);
      setPayslips(p.items || []);
      setPayslipCompany(p.company || null);
      setLeaveTypes(lt.items || []);
      setLeaveReqs(lr.items || []);
    }
  };

  useEffect(() => { load(month, year); }, [month, year]);

  if (!d) return <Loading />;
  if (d.error) return <>
    <PageHeader
      eyebrow="EMPLOYEE SELF-SERVICE"
      title="Hồ sơ cá nhân"
      subtitle="Quản lý thông tin tài khoản và hồ sơ nhân viên được liên kết."
      actions={<Link className="btn ghost" to="/change-password"><KeyRound size={17} /> Đổi mật khẩu</Link>}
    />
    <section className="card" style={{ padding: 24 }}>
      <Empty title="Chưa liên kết hồ sơ nhân viên" detail={d.error} />
      {canLinkUsers ? (
        <div style={{ display: 'flex', justifyContent: 'center', marginTop: 14 }}>
          <Link className="btn primary" to="/system?tab=users">Liên kết tài khoản nhân viên</Link>
        </div>
      ) : (
        <p style={{ textAlign: 'center', color: 'var(--muted)', fontSize: 13, marginTop: 12, marginBottom: 0 }}>
          Vui lòng liên hệ bộ phận Nhân sự (HR) để liên kết tài khoản của bạn với hồ sơ nhân viên.
        </p>
      )}
    </section>
  </>;

  const e = d.employee;
  const todayRec = att?.todayRecord;
  const attRecords = att?.records || [];
  const tsRow = att?.timesheet || null;
  const contracts = d.contracts || [];
  const profileRequests = d.requests || [];
  const dependents = Array.isArray(e.dependents) ? e.dependents : [];
  const totalWorkedHours = attRecords.reduce((sum, r) => sum + Number(r.worked_hours || 0), 0);
  const pendingRequestsCount =
    leaveReqs.filter(r => r.status === 'pending').length +
    (att?.adjustments || []).filter(a => a.status === 'pending').length +
    profileRequests.filter(r => r.status === 'pending').length;

  const bankDisplay = e.bank_account_number
    ? `${e.bank_account_number}${e.bank_name ? ` (${e.bank_name})` : ''}`
    : '—';

  const openTodayAdjustment = () => {
    setAdjPrefill({
      work_date: localIsoDate(),
      requested_check_in: todayRec?.check_in_label || '08:00',
      requested_check_out: todayRec?.check_out_label || '17:30'
    });
    setOpenAdj(true);
  };

  const cancelLeaveReq = async id => {
    if (!window.confirm('Hủy đơn xin nghỉ / OT đang chờ duyệt này?')) return;
    try {
      await api(`/leave/requests/${id}`, { method: 'DELETE' });
      notify('Đã hủy đơn thành công.');
      await load();
    } catch (ex) {
      notify(ex.message || 'Không thể hủy đơn.', 'error');
    }
  };

  const cancelProfileReq = async reqRow => {
    const reqId = entityId(reqRow);
    if (!reqId) return;
    if (!window.confirm('Hủy yêu cầu cập nhật hồ sơ / người phụ thuộc đang chờ duyệt này?')) return;
    setBusyCancelReqId(reqId);
    try {
      await api(`/self-service/requests/${reqId}`, { method: 'DELETE' });
      notify('Đã hủy yêu cầu thành công.');
      await load();
    } catch (ex) {
      notify(ex.message || 'Không thể hủy yêu cầu.', 'error');
    } finally {
      setBusyCancelReqId(null);
    }
  };

  const confirmPayslip = async item => {
    const itemId = entityId(item);
    if (!itemId) return;
    setBusyPayslipId(itemId);
    try {
      await api(`/payroll/my/${itemId}/confirm`, { method: 'POST' });
      notify('Đã xác nhận phiếu lương chính xác.');
      await load();
    } catch (ex) {
      notify(ex.message || 'Không thể xác nhận phiếu lương.', 'error');
    } finally {
      setBusyPayslipId(null);
    }
  };

  return <>
    {toast && <Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

    <PageHeader
      eyebrow="EMPLOYEE SELF-SERVICE"
      title="Cổng thông tin cá nhân"
      subtitle="Theo dõi lịch chấm công, bảng lương, phép năm, gửi đơn nghỉ phép / giải trình và cập nhật hồ sơ."
      actions={<>
        <Link className="btn ghost" to="/change-password"><KeyRound size={17} /> Đổi mật khẩu</Link>
        <button type="button" className="btn ghost" onClick={() => setOpenBadge(true)}><QrCode size={17} /> Bảng tên QR</button>
        <button type="button" className="btn ghost" onClick={() => { setAdjPrefill(null); setOpenAdj(true); }}><Edit3 size={17} /> Giải trình công</button>
        <button type="button" className="btn ghost" onClick={() => setOpenProfileReq(true)}><Send size={17} /> Cập nhật hồ sơ</button>
        <button type="button" className="btn primary" onClick={() => setOpenLeave(true)}><CalendarOff size={17} /> Xin nghỉ / OT</button>
      </>}
    />

    <section className="self-hero card">
      <div className="profile-avatar">{initials(e.full_name)}</div>
      <div style={{ flex: 1 }}>
        <h2>{e.full_name}</h2>
        <p>{e.employee_code} · {e.position_name || '—'} · {e.department_name || '—'} · {e.branch_name || '—'}</p>
        <div className="self-badges-row" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <Badge value={e.employment_status} />
          {att?.leaveBalance && <span className="badge neutral">
            Phép năm còn: {att.leaveBalance.remaining_annual}/{att.leaveBalance.annual_quota} ngày
          </span>}
          <span className="badge neutral">Người phụ thuộc: {e.tax_dependents ?? 0} người</span>
        </div>
      </div>
    </section>

    <TodayAttendanceCard todayRec={todayRec} onOpenAdjustment={openTodayAdjustment} />

    <div className="self-stats-grid">
      <div className="stat-card">
        <span className="stat-icon"><CalendarCheck2 size={20} /></span>
        <div>
          <span className="stat-label">Công tháng {String(month).padStart(2, '0')}/{year}</span>
          <strong className="stat-value">{tsRow ? `${tsRow.payable_work_days}/${att?.standardWorkDays ?? DEFAULT_STANDARD_WORK_DAYS}` : attRecords.length}</strong>
          <small className="stat-detail">
            {tsRow?.unpaid_leave_days > 0
              ? `Nghỉ không phép (không hưởng lương): ${tsRow.unpaid_leave_days} ngày`
              : `Tổng ${totalWorkedHours.toFixed(1)} giờ làm`}
          </small>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon green"><WalletCards size={20} /></span>
        <div>
          <span className="stat-label">Kỳ lương gần nhất</span>
          <strong className="stat-value">{payslips[0] ? money(payslips[0].net_salary) : '—'}</strong>
          <small className="stat-detail">{payslips.length} phiếu lương đã phát hành</small>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon purple"><CalendarOff size={20} /></span>
        <div>
          <span className="stat-label">Phép năm còn lại</span>
          <strong className="stat-value">{att?.leaveBalance ? `${att.leaveBalance.remaining_annual}/${att.leaveBalance.annual_quota}` : '—'}</strong>
          <small className="stat-detail">
            {att?.leaveBalance?.is_probation
              ? 'Đang thử việc · Chưa dùng phép năm'
              : att?.leaveBalance?.remaining_annual <= 0
                ? 'Hết phép năm · Nghỉ thêm tính không lương'
                : `Đã dùng ${att?.leaveBalance?.used_annual || 0} ngày trong năm`}
          </small>
        </div>
      </div>
      <div className="stat-card">
        <span className="stat-icon orange"><Clock3 size={20} /></span>
        <div>
          <span className="stat-label">Đơn chờ duyệt</span>
          <strong className="stat-value">{pendingRequestsCount}</strong>
          <small className="stat-detail">Nghỉ phép, OT, giải trình &amp; hồ sơ</small>
        </div>
      </div>
    </div>

    <div className="attendance-tabs" role="tablist">
      <button type="button" className={tab === 'overview' ? 'active' : ''} onClick={() => setTab('overview')}>
        <UserRound size={16} /> Tổng quan
      </button>
      <button type="button" className={tab === 'calendar' ? 'active' : ''} onClick={() => setTab('calendar')}>
        <CalendarDays size={16} /> Lịch chấm công tháng
      </button>
      <button type="button" className={tab === 'requests' ? 'active' : ''} onClick={() => setTab('requests')}>
        <FileText size={16} /> Đơn từ của tôi {pendingRequestsCount > 0 && <em className="tab-pill">{pendingRequestsCount}</em>}
      </button>
      <button type="button" className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>
        <Briefcase size={16} /> Hồ sơ, Lương &amp; Hợp đồng
      </button>
    </div>

    {tab === 'overview' && <div className="self-grid">
      <section className="card">
        <div className="card-head">
          <div><h3>Chấm công tháng {String(month).padStart(2, '0')}/{year}</h3><p>{attRecords.length} ngày công đã ghi nhận</p></div>
          <div style={{ display: 'flex', gap: 10 }}>
            <button type="button" className="link-btn" onClick={() => setTab('calendar')}>Xem lịch công</button>
            <button type="button" className="link-btn" onClick={openTodayAdjustment}>Giải trình công</button>
          </div>
        </div>
        <div className="simple-list">
          {attRecords.slice(0, 8).map(r => <div key={entityId(r) || r.work_date}>
            <span>
              <strong>{fmtDate(r.work_date)} · {r.check_in_label || '—'} → {r.check_out_label || '—'}</strong>
              <small>{methodLabel(r.check_in_method)} · {r.worked_hours || 0}h làm</small>
            </span>
            <Badge value={attendanceStatusLabel(r.status)} tone={r.status === 'present' ? 'success' : 'warning'} />
          </div>)}
          {!attRecords.length && <Empty title="Chưa có dữ liệu chấm công tháng này" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Phiếu lương của tôi</h3><p>{payslips.length} kỳ lương đã duyệt · Xem, xác nhận hoặc gửi thắc mắc</p></div>
        </div>
        <div className="simple-list">
          {payslips.slice(0, 6).map(p => (
            <PayslipRow
              key={entityId(p) || p.payroll_period_id}
              item={p}
              busy={busyPayslipId === entityId(p)}
              onView={() => setSelectedPayslip(p)}
              onConfirm={() => confirmPayslip(p)}
              onDispute={() => setDisputePayslip(p)}
            />
          ))}
          {!payslips.length && <Empty title="Chưa có phiếu lương đã phát hành" detail="Phiếu lương sẽ xuất hiện tại đây sau khi kỳ lương được phê duyệt." />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Đơn nghỉ phép, OT &amp; Giải trình</h3><p>{leaveReqs.length + (att?.adjustments?.length || 0)} đơn đã gửi</p></div>
          <button type="button" className="link-btn" onClick={() => setTab('requests')}>Xem tất cả</button>
        </div>
        <div className="request-list">
          {leaveReqs.slice(0, 5).map(r => <div key={`lv-${entityId(r)}`}>
            <span className="request-icon"><CalendarOff size={18} /></span>
            <span><strong>{r.leave_name}</strong><small>{fmtDate(r.start_date)} · {r.reason}</small></span>
            <Badge value={r.status} />
          </div>)}
          {(att?.adjustments || []).slice(0, 5).map(a => <div key={`adj-${entityId(a)}`}>
            <span className="request-icon"><Clock3 size={18} /></span>
            <span><strong>Giải trình {fmtDate(a.work_date)}</strong><small>{a.requested_check_in}–{a.requested_check_out} · {a.reason}</small></span>
            <Badge value={a.status} />
          </div>)}
          {!leaveReqs.length && !(att?.adjustments || []).length && <Empty title="Chưa có đơn từ" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Thông tin liên hệ &amp; Pháp lý</h3><p>Dữ liệu đang được HR quản lý</p></div>
          <button type="button" className="link-btn" onClick={() => setTab('profile')}>Xem đầy đủ</button>
        </div>
        <div className="detail-grid one">
          <Info icon={Phone} label="Số điện thoại" value={e.phone} />
          <Info icon={Mail} label="Email" value={e.email} />
          <Info icon={IdCard} label="CCCD" value={e.identity_number_masked || '—'} />
          <Info icon={Landmark} label="Tài khoản ngân hàng" value={bankDisplay} />
        </div>
      </section>
    </div>}

    {tab === 'calendar' && <section className="card">
      <div className="card-head">
        <div>
          <h3>Lịch chấm công tháng {String(month).padStart(2, '0')}/{year}</h3>
          <p>Theo dõi ngày công đi làm, đi muộn, nghỉ phép hưởng lương, nghỉ không phép (không hưởng lương) và ngày lễ</p>
        </div>
        <div className="page-actions">
          <select value={month} onChange={ev => setMonth(Number(ev.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>Tháng {m}</option>)}
          </select>
          <select value={year} onChange={ev => setYear(Number(ev.target.value))}>
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>Năm {y}</option>)}
          </select>
          <button type="button" className="btn ghost small" style={{ minHeight: 44 }} onClick={() => { setAdjPrefill(null); setOpenAdj(true); }}><Edit3 size={14} /> Giải trình công</button>
        </div>
      </div>
      {att?.differsFromCalendar && att?.calendarWorkDays !== undefined && (
        <div
          className="payroll-policy-note"
          role="status"
          style={{ margin: '0 0 12px', background: '#fffbeb', borderColor: '#fde68a', color: '#92400e' }}
        >
          <AlertTriangle size={16} style={{ flex: 'none' }} />
          <span>
            <strong>Lưu ý công chuẩn tháng {String(month).padStart(2, '0')}/{year}:</strong> Công làm việc theo lịch (T2–T6 + ½ T7) là <strong>{att.calendarWorkDays} ngày</strong>, khác với công chuẩn cấu hình của công ty là <strong>{att.standardWorkDays ?? DEFAULT_STANDARD_WORK_DAYS} ngày</strong>.
          </span>
        </div>
      )}
      {tsRow
        ? <TimesheetCalendar
            row={tsRow}
            month={month}
            year={year}
            daysInMonth={att?.daysInMonth || 30}
            standardWorkDays={att?.standardWorkDays ?? DEFAULT_STANDARD_WORK_DAYS}
            calendarWorkDays={att?.calendarWorkDays ?? null}
            onSelectDay={(dayNum, cell) => {
              const iso = `${year}-${String(month).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
              setAdjPrefill({
                work_date: iso,
                requested_check_in: cell?.check_in || '08:00',
                requested_check_out: cell?.check_out || '17:30'
              });
              setOpenAdj(true);
            }}
          />
        : <Empty title="Chưa có dữ liệu lịch công tháng này" />}
    </section>}

    {tab === 'requests' && <div className="self-grid">
      <section className="card">
        <div className="card-head">
          <div><h3>Đơn xin nghỉ phép &amp; OT</h3><p>{leaveReqs.length} đơn đã gửi</p></div>
          <button type="button" className="btn primary small" style={{ minHeight: 44 }} onClick={() => setOpenLeave(true)}><Plus size={14} /> Tạo đơn mới</button>
        </div>
        <div className="request-list">
          {leaveReqs.map(r => <div key={`lv-all-${entityId(r)}`}>
            <span className="request-icon"><CalendarOff size={18} /></span>
            <span>
              <strong>{r.leave_name}</strong>
              <small>{fmtDate(r.start_date)}{r.end_date && r.end_date !== r.start_date ? ` → ${fmtDate(r.end_date)}` : ''} · {r.reason}</small>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge value={r.status} />
              {r.status === 'pending' && (
                <button
                  type="button"
                  className="btn danger small"
                  style={{ minHeight: 38, padding: '0 10px' }}
                  title="Hủy đơn"
                  onClick={() => cancelLeaveReq(entityId(r))}
                >
                  <Trash2 size={14} /> Hủy
                </button>
              )}
            </div>
          </div>)}
          {!leaveReqs.length && <Empty title="Chưa có đơn nghỉ phép hoặc OT" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Giải trình chấm công &amp; Cập nhật hồ sơ</h3><p>{(att?.adjustments?.length || 0) + profileRequests.length} yêu cầu</p></div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="btn ghost small" style={{ minHeight: 44 }} onClick={() => setOpenDependent(true)}><UserPlus size={14} /> Người phụ thuộc</button>
            <button type="button" className="btn ghost small" style={{ minHeight: 44 }} onClick={openTodayAdjustment}><Edit3 size={14} /> Giải trình công</button>
          </div>
        </div>
        <div className="request-list">
          {(att?.adjustments || []).map(a => <div key={`adj-all-${entityId(a)}`}>
            <span className="request-icon"><Clock3 size={18} /></span>
            <span><strong>Giải trình {fmtDate(a.work_date)}</strong><small>{a.requested_check_in}–{a.requested_check_out} · {a.reason}</small></span>
            <Badge value={a.status} />
          </div>)}
          {profileRequests.map(r => {
            const reqId = entityId(r);
            const code = r.field_code || r.field_name;
            const isDependent = code === 'dependent_registration';
            return <div key={`prof-all-${reqId}`}>
              <span className="request-icon">{isDependent ? <Users size={18} /> : <ShieldCheck size={18} />}</span>
              <span>
                <strong>{FIELD_LABELS[code] || code}</strong>
                <small>
                  {isDependent
                    ? (r.dependent_info?.full_name
                      ? `${r.dependent_info.full_name} · ${r.dependent_info.relationship || '—'} · SN ${r.dependent_info.birth_year || '—'} · ${r.dependent_info.id_number || '—'}`
                      : r.new_value)
                    : `${r.old_value || '—'} → ${r.new_value}`}
                </small>
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <Badge value={r.status} />
                {r.status === 'pending' && (
                  <button
                    type="button"
                    className="btn danger small"
                    style={{ minHeight: 38, padding: '0 10px' }}
                    disabled={busyCancelReqId === reqId}
                    onClick={() => cancelProfileReq(r)}
                  >
                    <Trash2 size={14} /> {busyCancelReqId === reqId ? 'Đang hủy...' : 'Hủy'}
                  </button>
                )}
              </div>
            </div>;
          })}
          {!(att?.adjustments || []).length && !profileRequests.length && <Empty title="Chưa có giải trình hay yêu cầu hồ sơ" />}
        </div>
      </section>
    </div>}

    {tab === 'profile' && <div className="self-grid">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section className="card">
          <div className="card-head">
            <div><h3>Thông tin công việc, Pháp lý &amp; Liên hệ</h3><p>Hồ sơ nhân sự tại T&amp;H 79</p></div>
            <button type="button" className="link-btn" style={{ minHeight: 44 }} onClick={() => setOpenProfileReq(true)}>Yêu cầu cập nhật</button>
          </div>
          <div className="detail-grid one">
            <Info icon={Briefcase} label="Mã nhân viên / Chức vụ" value={`${e.employee_code} · ${e.position_name || '—'}`} />
            <Info icon={Building2} label="Chi nhánh / Phòng ban" value={`${e.branch_name || '—'} · ${e.department_name || '—'}`} />
            <Info icon={CalendarCheck2} label="Ngày nhận việc" value={fmtDate(e.join_date)} />
            <Info icon={Phone} label="Số điện thoại" value={e.phone} />
            <Info icon={Mail} label="Email" value={e.email} />
            <Info icon={MapPin} label="Nơi ở hiện tại" value={e.current_address} />
            <Info icon={MapPin} label="Địa chỉ thường trú" value={e.permanent_address} />
            <Info icon={IdCard} label="CCCD" value={e.identity_number_masked || '—'} />
            <Info icon={FileText} label="Mã số thuế" value={e.tax_code || '—'} />
            <Info icon={ShieldCheck} label="Số BHXH" value={e.social_insurance_number || '—'} />
            <Info icon={CreditCard} label="Tài khoản ngân hàng" value={bankDisplay} />
            <Info icon={Users} label="Người phụ thuộc" value={`${e.tax_dependents ?? 0} người`} />
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div>
              <h3>Người phụ thuộc (Giảm trừ gia cảnh)</h3>
              <p>Đang áp dụng: {e.tax_dependents ?? 0} người phụ thuộc</p>
            </div>
            <button type="button" className="btn primary small" style={{ minHeight: 44 }} onClick={() => setOpenDependent(true)}>
              <UserPlus size={15} /> Đăng ký người phụ thuộc
            </button>
          </div>
          <div className="simple-list">
            {dependents.map((dep, idx) => (
              <div key={dep.id || `${dep.full_name}-${dep.id_number || idx}`} style={{ alignItems: 'flex-start' }}>
                <span>
                  <strong>{dep.full_name || '—'}</strong>
                  <small>
                    {dep.relationship || 'Người phụ thuộc'}
                    {dep.birth_year ? ` · Sinh năm ${dep.birth_year}` : ''}
                    {dep.id_number ? ` · CCCD/GKS: ${dep.id_number}` : ''}
                  </small>
                </span>
                <span className="badge success">Đã đăng ký</span>
              </div>
            ))}
            {!dependents.length && (
              <Empty
                title="Chưa có danh sách chi tiết người phụ thuộc"
                detail={Number(e.tax_dependents || 0) > 0
                  ? `Hồ sơ hiện đang tính giảm trừ ${e.tax_dependents} người phụ thuộc. Bạn có thể gửi thêm hồ sơ đăng ký mới tại đây.`
                  : 'Bấm "Đăng ký người phụ thuộc" để gửi thông tin và minh chứng cho HR duyệt giảm trừ thuế TNCN.'}
              />
            )}
          </div>
        </section>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <section className="card">
          <div className="card-head">
            <div><h3>Phiếu lương của tôi</h3><p>{payslips.length} phiếu lương đã phát hành</p></div>
          </div>
          <div className="simple-list">
            {payslips.map(p => (
              <PayslipRow
                key={entityId(p) || p.payroll_period_id}
                item={p}
                busy={busyPayslipId === entityId(p)}
                onView={() => setSelectedPayslip(p)}
                onConfirm={() => confirmPayslip(p)}
                onDispute={() => setDisputePayslip(p)}
              />
            ))}
            {!payslips.length && <Empty title="Chưa có phiếu lương đã phát hành" detail="Phiếu lương sẽ hiển thị khi kỳ lương được duyệt." />}
          </div>
        </section>

        <section className="card">
          <div className="card-head">
            <div><h3>Hợp đồng lao động</h3><p>{contracts.length} hợp đồng đã lưu trữ</p></div>
          </div>
          <div className="simple-list">
            {contracts.map(c => {
              const contractId = entityId(c);
              const files = Array.isArray(c.files) ? c.files.filter(f => Boolean(entityId(f))) : [];
              return <div key={contractId || c.contract_no} style={{ flexDirection: 'column', alignItems: 'stretch', gap: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <span style={{ display: 'flex', flexDirection: 'column' }}>
                    <strong>{c.contract_no || `Hợp đồng #${contractId}`}</strong>
                    <small>{(c.contract_type_name || c.contract_type) ? `${c.contract_type_name || c.contract_type} · ` : ''}{fmtDate(c.start_date)} → {fmtDate(c.end_date)}</small>
                  </span>
                  <Badge value={c.status} />
                </div>
                {files.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {files.map(file => {
                      const fileId = entityId(file);
                      const fileUrl = apiUrl(`/contracts/files/${fileId}`);
                      const fileName = file.original_name || file.file_name || file.filename || `Hop-dong-${c.contract_no || contractId}.pdf`;
                      return <div
                        key={fileId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 8,
                          flexWrap: 'wrap',
                          padding: '8px 10px',
                          borderRadius: 10,
                          background: 'var(--surface2)',
                          border: '1px solid var(--line)'
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontWeight: 600, minWidth: 0, wordBreak: 'break-word' }}>
                          <FileText size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} />
                          <span>{fileName}</span>
                        </span>
                        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                          <a
                            href={fileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn ghost small"
                            style={{ minHeight: 40 }}
                          >
                            <ExternalLink size={14} /> Xem
                          </a>
                          <a
                            href={fileUrl}
                            download={fileName}
                            className="btn ghost small"
                            style={{ minHeight: 40 }}
                          >
                            <Download size={14} /> Tải PDF
                          </a>
                        </div>
                      </div>;
                    })}
                  </div>
                )}
              </div>;
            })}
            {!contracts.length && <Empty title="Chưa có hợp đồng lao động" />}
          </div>
        </section>
      </div>
    </div>}

    <Modal open={openBadge} onClose={() => setOpenBadge(false)} title="Bảng tên / Thẻ nhân viên điện tử" wide>
      <EmployeeBadgeCard
        employee={e}
        badgeCode={att?.biometric?.badge_code}
        qrPayload={att?.biometric?.qr_payload}
        faceImage={att?.biometric?.face_image}
      />
    </Modal>

    <Modal open={openLeave} onClose={() => setOpenLeave(false)} title="Xin nghỉ phép / Đăng ký OT">
      <SelfLeaveForm types={leaveTypes} leaveBalance={att?.leaveBalance} done={async msg => { setOpenLeave(false); notify(msg); await load(); }} />
    </Modal>

    <Modal open={openAdj} onClose={() => { setOpenAdj(false); setAdjPrefill(null); }} title="Gửi giải trình chấm công">
      <AdjustmentForm key={adjPrefill?.work_date || 'default'} initial={adjPrefill} done={async msg => { setOpenAdj(false); setAdjPrefill(null); notify(msg); await load(); }} />
    </Modal>

    <Modal open={openProfileReq} onClose={() => setOpenProfileReq(false)} title="Yêu cầu cập nhật thông tin">
      <RequestForm employee={e} done={() => { setOpenProfileReq(false); notify('Đã gửi yêu cầu cập nhật.'); load(); }} />
    </Modal>

    <Modal open={openDependent} onClose={() => setOpenDependent(false)} title="Đăng ký người phụ thuộc">
      <DependentRegistrationForm done={async () => {
        setOpenDependent(false);
        notify('Đã gửi hồ sơ đăng ký người phụ thuộc chờ HR duyệt.');
        await load();
      }} />
    </Modal>

    <Modal open={Boolean(disputePayslip)} onClose={() => setDisputePayslip(null)} title="Gửi thắc mắc phiếu lương">
      {disputePayslip && (
        <PayslipDisputeForm
          item={disputePayslip}
          onCancel={() => setDisputePayslip(null)}
          done={async () => {
            setDisputePayslip(null);
            notify('Đã gửi thắc mắc phiếu lương tới bộ phận Nhân sự / Kế toán.');
            await load();
          }}
        />
      )}
    </Modal>

    <PayslipModal
      data={selectedPayslip ? {
        item: selectedPayslip,
        period: selectedPayslip.period || {
          salary_name: selectedPayslip.salary_name,
          salary_month: selectedPayslip.salary_month,
          salary_year: selectedPayslip.salary_year
        },
        employee: e,
        company: payslipCompany || {}
      } : null}
      onClose={() => setSelectedPayslip(null)}
      notify={notify}
    />
  </>;
}

function TodayAttendanceCard({ todayRec, onOpenAdjustment }) {
  const [clock, setClock] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(id);
  }, []);

  const hasCheckIn = Boolean(todayRec?.check_in_label);
  const hasCheckOut = Boolean(todayRec?.check_out_label);

  let statusText = 'Chưa chấm công';
  let statusBadgeClass = 'badge warning';
  let statusSubtext = 'Chưa ghi nhận lượt vào / ra trong ngày hôm nay.';

  if (hasCheckIn && !hasCheckOut) {
    statusText = `Đang làm việc · Vào ${todayRec.check_in_label}`;
    statusBadgeClass = 'badge';
    statusSubtext = `Phương thức: ${methodLabel(todayRec.check_in_method)} · Chưa chấm giờ ra`;
  } else if (hasCheckIn && hasCheckOut) {
    statusText = `Đã tan ca · ${formatWorkedHours(todayRec.worked_hours)}h`;
    statusBadgeClass = 'badge success';
    statusSubtext = `Vào ${todayRec.check_in_label} · Ra ${todayRec.check_out_label} · ${methodLabel(todayRec.check_in_method)}`;
  }

  const weekday = VN_WEEKDAY_FMT.format(clock);
  const formattedDate = VN_DATE_FMT.format(clock);

  return (
    <section
      className="card"
      aria-label="Trạng thái chấm công hôm nay"
      style={{
        padding: '18px 20px',
        marginBottom: 14,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 16,
        flexWrap: 'wrap',
        borderLeft: '4px solid #2468e5'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', flex: '1 1 320px' }}>
        <div
          style={{
            padding: '10px 14px',
            borderRadius: 12,
            background: 'var(--primary-soft)',
            border: '1px solid var(--line)',
            minWidth: 146
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, fontWeight: 700, color: 'var(--primary)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
            <Clock3 size={14} /> Hôm nay
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.2, marginTop: 2, fontVariantNumeric: 'tabular-nums', color: 'var(--text)' }}>
            {formatClock(clock)}
          </div>
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2, textTransform: 'capitalize' }}>
            {weekday}, {formattedDate}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 200 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span
              className={statusBadgeClass}
              style={hasCheckIn && !hasCheckOut
                ? { background: 'var(--primary-soft)', color: 'var(--primary)', fontWeight: 800, padding: '4px 10px', fontSize: 12.5 }
                : { padding: '4px 10px', fontSize: 12.5 }}
            >
              {statusText}
            </span>
            {todayRec?.status && (
              <Badge value={attendanceStatusLabel(todayRec.status)} tone={todayRec.status === 'present' ? 'success' : 'warning'} />
            )}
          </div>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{statusSubtext}</span>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn primary"
          style={{ minHeight: 44 }}
          onClick={onOpenAdjustment}
        >
          <Edit3 size={16} /> Gửi giải trình công
        </button>
      </div>
    </section>
  );
}

function PayslipRow({ item, busy, onView, onConfirm, onDispute }) {
  const feedbackStatus = item.payslip_feedback_status || '';
  const badge = feedbackBadgeMeta(feedbackStatus);
  const title = item.salary_name || (
    item.salary_month
      ? `Kỳ lương tháng ${String(item.salary_month).padStart(2, '0')}/${item.salary_year}`
      : `Kỳ lương #${item.payroll_period_id}`
  );

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'stretch',
        gap: 10,
        padding: '12px 4px',
        borderBottom: '1px solid var(--line)'
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0, flex: '1 1 220px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5 }}>
              {title} · {item.actual_work_days ?? 0}/{item.standard_work_days ?? DEFAULT_STANDARD_WORK_DAYS} công
            </strong>
            <span className={`badge ${badge.tone}`}>{badge.label}</span>
          </div>
          <small style={{ fontSize: 12, color: 'var(--muted)' }}>
            Gross: {money(item.gross_salary)} · Khấu trừ: {money(item.total_deduction)}
          </small>
          {feedbackStatus === 'disputed' && item.payslip_feedback_note && (
            <small style={{ fontSize: 12, color: 'var(--red)' }}>
              Thắc mắc đã gửi: {item.payslip_feedback_note}
            </small>
          )}
          {feedbackStatus === 'resolved' && item.payslip_feedback_resolution && (
            <small style={{ fontSize: 12, color: 'var(--green)' }}>
              Phản hồi HR: {item.payslip_feedback_resolution}
            </small>
          )}
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
          <strong style={{ color: 'var(--green)', fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>
            {money(item.net_salary)}
          </strong>
          <small style={{ color: 'var(--muted)', fontSize: 11.5 }}>Thực lĩnh</small>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn ghost small" style={{ minHeight: 40 }} onClick={onView}>
          <FileText size={14} /> Xem phiếu lương
        </button>
        {feedbackStatus !== 'confirmed' && (
          <>
            <button
              type="button"
              className="btn primary small"
              style={{ minHeight: 40 }}
              disabled={busy}
              onClick={onConfirm}
            >
              <CheckCircle2 size={14} /> {busy ? 'Đang xác nhận...' : 'Xác nhận đúng'}
            </button>
            <button
              type="button"
              className="btn ghost small"
              style={{ minHeight: 40 }}
              disabled={busy}
              onClick={onDispute}
            >
              <MessageSquareWarning size={14} /> {feedbackStatus === 'disputed' ? 'Cập nhật thắc mắc' : 'Gửi thắc mắc'}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

function PayslipDisputeForm({ item, onCancel, done }) {
  const [note, setNote] = useState(item?.payslip_feedback_note || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const itemId = entityId(item);
  const title = item.salary_name || (item.salary_month ? `Kỳ lương ${String(item.salary_month).padStart(2, '0')}/${item.salary_year}` : `Kỳ lương #${item.payroll_period_id}`);

  const submit = async ev => {
    ev.preventDefault();
    setError('');
    const trimmed = String(note || '').trim();
    if (trimmed.length < 5) {
      setError('Vui lòng mô tả thắc mắc tối thiểu 5 ký tự để bộ phận Nhân sự / Kế toán đối chiếu.');
      return;
    }
    setBusy(true);
    try {
      await api(`/payroll/my/${itemId}/dispute`, {
        method: 'POST',
        body: JSON.stringify({ note: trimmed })
      });
      await done();
    } catch (ex) {
      setError(ex.message || 'Không thể gửi thắc mắc phiếu lương.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit}>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div style={{ padding: '10px 12px', borderRadius: 10, background: 'var(--surface2)', border: '1px solid var(--line)', fontSize: 13 }}>
        <strong>{title}</strong>
        <div style={{ color: 'var(--muted)', marginTop: 2 }}>Thực lĩnh: {money(item.net_salary)} · {item.actual_work_days ?? 0} công</div>
      </div>
      <label>
        Nội dung thắc mắc (tối thiểu 5 ký tự)
        <textarea
          required
          minLength={5}
          maxLength={1000}
          rows={4}
          value={note}
          onChange={ev => setNote(ev.target.value)}
          placeholder="VD: Ngày công thực tế tháng này của tôi là 25 công nhưng phiếu lương đang ghi 24 công..."
        />
      </label>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
        <button type="button" className="btn ghost" style={{ minHeight: 44 }} onClick={onCancel} disabled={busy}>Đóng</button>
        <button type="submit" className="btn primary" style={{ minHeight: 44 }} disabled={busy}>
          <Send size={15} /> {busy ? 'Đang gửi...' : 'Gửi thắc mắc'}
        </button>
      </div>
    </form>
  );
}

function DependentRegistrationForm({ done }) {
  const currentYear = new Date().getFullYear();
  const [f, setF] = useState({
    full_name: '',
    relationship: DEPENDENT_RELATIONSHIPS[0],
    birth_year: '',
    id_number: '',
    reason: ''
  });
  const [proofDataUrl, setProofDataUrl] = useState('');
  const [proofFileName, setProofFileName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFileChange = ev => {
    setError('');
    const file = ev.target.files?.[0];
    if (!file) {
      setProofDataUrl('');
      setProofFileName('');
      return;
    }
    if (file.size > MAX_PROOF_BYTES) {
      setError('Tệp minh chứng vượt quá 1,5MB. Vui lòng nén hoặc chọn tệp nhỏ hơn.');
      ev.target.value = '';
      setProofDataUrl('');
      setProofFileName('');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setProofDataUrl(typeof reader.result === 'string' ? reader.result : '');
      setProofFileName(file.name);
    };
    reader.onerror = () => {
      setError('Không thể đọc tệp minh chứng. Vui lòng thử lại.');
      setProofDataUrl('');
      setProofFileName('');
    };
    reader.readAsDataURL(file);
  };

  const submit = async ev => {
    ev.preventDefault();
    setError('');
    const full_name = String(f.full_name || '').trim();
    const relationship = String(f.relationship || '').trim();
    const birthYearNum = Number(f.birth_year);
    const id_number = String(f.id_number || '').trim();
    const reason = String(f.reason || '').trim();

    if (full_name.length < 2) {
      setError('Vui lòng nhập họ và tên người phụ thuộc (ít nhất 2 ký tự).');
      return;
    }
    if (!DEPENDENT_RELATIONSHIPS.includes(relationship)) {
      setError('Vui lòng chọn mối quan hệ hợp lệ.');
      return;
    }
    if (!isValidNumber(birthYearNum, { min: 1900, max: currentYear, integer: true })) {
      setError(`Năm sinh phải là số nguyên từ 1900 đến ${currentYear}.`);
      return;
    }
    if (id_number.length < 4 || id_number.length > 40) {
      setError('Số CCCD / Giấy khai sinh phải có từ 4 đến 40 ký tự.');
      return;
    }

    const dependent_info = {
      full_name,
      relationship,
      birth_year: birthYearNum,
      id_number
    };
    const summaryString = `${full_name} (${relationship}, SN ${birthYearNum}, CCCD/GKS: ${id_number})`;

    setBusy(true);
    try {
      await api('/self-service/requests', {
        method: 'POST',
        body: JSON.stringify({
          field_name: 'dependent_registration',
          new_value: summaryString,
          dependent_info,
          proof_data_url: proofDataUrl || undefined,
          proof_file_name: proofFileName || undefined,
          reason
        })
      });
      await done();
    } catch (ex) {
      setError(ex.message || 'Không thể gửi đăng ký người phụ thuộc.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="form-stack" onSubmit={submit}>
      {error && <div className="form-error" role="alert">{error}</div>}
      <label>
        Họ và tên người phụ thuộc
        <input
          type="text"
          required
          minLength={2}
          maxLength={120}
          placeholder="VD: Nguyễn Minh An"
          value={f.full_name}
          onChange={ev => setF({ ...f, full_name: ev.target.value })}
        />
      </label>
      <div className="two-col">
        <label>
          Quan hệ
          <select value={f.relationship} onChange={ev => setF({ ...f, relationship: ev.target.value })}>
            {DEPENDENT_RELATIONSHIPS.map(rel => <option key={rel} value={rel}>{rel}</option>)}
          </select>
        </label>
        <label>
          Năm sinh
          <input
            type="number"
            required
            min={1900}
            max={currentYear}
            placeholder="VD: 2020"
            value={f.birth_year}
            onChange={ev => setF({ ...f, birth_year: ev.target.value })}
          />
        </label>
      </div>
      <label>
        Số CCCD / Giấy khai sinh
        <input
          type="text"
          required
          minLength={4}
          maxLength={40}
          placeholder="VD: 079220001234 hoặc Số GKS"
          value={f.id_number}
          onChange={ev => setF({ ...f, id_number: ev.target.value })}
        />
      </label>
      <label>
        Tệp minh chứng (Ảnh / PDF, tối đa 1,5MB — không bắt buộc)
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          onChange={handleFileChange}
        />
      </label>
      {proofFileName && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '8px 12px',
            borderRadius: 10,
            background: 'var(--surface2)',
            border: '1px solid var(--line)',
            fontSize: 12.5
          }}
        >
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0, wordBreak: 'break-word' }}>
            <Upload size={14} style={{ color: 'var(--primary)', flexShrink: 0 }} />
            <span>{proofFileName}</span>
          </span>
          <button
            type="button"
            className="btn ghost small"
            style={{ minHeight: 36 }}
            onClick={() => { setProofDataUrl(''); setProofFileName(''); }}
          >
            Xóa tệp
          </button>
        </div>
      )}
      {proofDataUrl.startsWith('data:image/') && (
        <img
          src={proofDataUrl}
          alt="Xem trước minh chứng"
          style={{ maxHeight: 150, objectFit: 'contain', borderRadius: 10, border: '1px solid var(--line)', background: 'var(--surface2)' }}
        />
      )}
      <label>
        Ghi chú bổ sung (không bắt buộc)
        <textarea
          rows={2}
          maxLength={1000}
          placeholder="VD: Đăng ký giảm trừ gia cảnh từ tháng này..."
          value={f.reason}
          onChange={ev => setF({ ...f, reason: ev.target.value })}
        />
      </label>
      <button type="submit" className="btn primary" style={{ minHeight: 44 }} disabled={busy}>
        <UserPlus size={16} /> {busy ? 'Đang gửi hồ sơ...' : 'Gửi đăng ký người phụ thuộc'}
      </button>
    </form>
  );
}

function Info({ icon: Icon, label, value }) {
  return <div className="info-item"><span><Icon size={18} /></span><div><small>{label}</small><strong>{value || '—'}</strong></div></div>;
}

function RequestForm({ employee, done }) {
  const [f, setF] = useState({ field_name: 'phone', new_value: employee.phone || '', reason: '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const change = key => setF({ ...f, field_name: key, new_value: employee[key] || '' });
  const submit = async e => {
    e.preventDefault(); setError('');
    const value = String(f.new_value || '').trim();
    if (value.length < 2 || value.length > 500) { setError('Giá trị mới phải có từ 2 đến 500 ký tự.'); return; }
    if (f.field_name === 'email' && !isValidEmail(value)) { setError('Email không đúng định dạng.'); return; }
    if (f.field_name === 'phone' && !isValidPhone(value)) { setError('Số điện thoại không đúng định dạng.'); return; }
    setBusy(true);
    try { await api('/self-service/requests', { method: 'POST', body: JSON.stringify({ ...f, new_value: value }) }); done(); }
    catch (ex) { setError(ex.message || 'Không thể gửi yêu cầu.'); }
    finally { setBusy(false); }
  };
  return <form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Thông tin muốn đổi<select value={f.field_name} onChange={e => change(e.target.value)}>{fields.map(x => <option value={x[0]} key={x[0]}>{x[1]}</option>)}</select></label>
    <label>Giá trị mới<textarea required minLength="2" maxLength="500" value={f.new_value} onChange={e => setF({ ...f, new_value: e.target.value })} /></label>
    <label>Lý do / ghi chú<textarea maxLength="1000" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></label>
    <button className="btn primary" style={{ minHeight: 44 }} disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi yêu cầu'}</button>
  </form>;
}

function SelfLeaveForm({ types, leaveBalance, done }) {
  const today = localIsoDate();
  const [f, setF] = useState({ request_kind: 'leave', leave_type_id: types[0]?.id || 1, start_date: today, end_date: today, hours: 2, reason: '' });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    setError('');
    if (!isValidDate(f.start_date) || !isValidDate(f.request_kind === 'overtime' ? f.start_date : f.end_date)) { setError('Ngày bắt đầu hoặc ngày kết thúc không hợp lệ.'); return; }
    if (f.start_date < today) { setError('Không thể gửi đơn cho ngày trong quá khứ.'); return; }
    if (f.request_kind === 'leave' && f.end_date < f.start_date) { setError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.'); return; }
    if (f.request_kind === 'overtime' && (!isValidNumber(f.hours, { min: 0.5, max: 12 }) || Number(f.hours) * 2 % 1 !== 0)) { setError('Số giờ OT phải từ 0,5 đến 12 giờ và theo bước 0,5 giờ.'); return; }
    if (String(f.reason || '').trim().length < 3) { setError('Lý do phải có ít nhất 3 ký tự.'); return; }
    setBusy(true);
    try { await api('/leave/requests', { method: 'POST', body: JSON.stringify(f) }); done(f.request_kind === 'overtime' ? 'Đã gửi đăng ký OT.' : 'Đã gửi đơn xin nghỉ phép.'); }
    catch (ex) { setError(ex.message || 'Không thể gửi đơn.'); }
    finally { setBusy(false); }
  };
  return <form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Loại đơn<select value={f.request_kind} onChange={e => setF({ ...f, request_kind: e.target.value })}><option value="leave">Đơn xin nghỉ phép</option><option value="overtime">Đăng ký tăng ca (OT)</option></select></label>
    {f.request_kind === 'leave' && leaveBalance && <div className={`leave-form-hint ${leaveBalance.is_probation || Number(leaveBalance.remaining_annual || 0) <= 0 ? 'warn' : 'info'}`}>
      {leaveBalance.is_probation
        ? <>Đang <b>thử việc</b>: chưa dùng được phép năm (nghỉ phép năm tính không lương; nghỉ ốm/thai sản theo BHXH; việc riêng Điều 115 vẫn hưởng lương).</>
        : <>Quỹ phép năm còn <b>{leaveBalance.remaining_annual}/{leaveBalance.annual_quota} ngày</b>{Number(leaveBalance.remaining_annual || 0) <= 0 ? (leaveBalance.allow_advance ? ' (đã hết phép năm; có thể ứng phép âm nếu được duyệt)' : ' (đã hết phép năm; vui lòng chọn Nghỉ không lương)') : (leaveBalance.allow_advance ? ' (chính sách cho phép ứng phép âm khi được duyệt)' : ' (không cho phép ứng quá số phép còn lại)')}.</>}
    </div>}
    {f.request_kind === 'leave' && <label>Loại phép<select value={f.leave_type_id} onChange={e => setF({ ...f, leave_type_id: e.target.value })}>{types.map(t => <option key={t.id} value={t.id}>{t.leave_name}</option>)}</select></label>}
    <div className="two-col">
      <label>{f.request_kind === 'overtime' ? 'Ngày tăng ca' : 'Từ ngày'}<input type="date" min={today} required value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value, end_date: f.request_kind === 'overtime' ? e.target.value : (f.end_date < e.target.value ? e.target.value : f.end_date) })} /></label>
      {f.request_kind === 'leave'
        ? <label>Đến ngày<input type="date" min={f.start_date || today} required value={f.end_date} onChange={e => setF({ ...f, end_date: e.target.value })} /></label>
        : <label>Số giờ OT<input type="number" step="0.5" min="0.5" max="12" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></label>}
    </div>
    <label>Lý do<textarea required rows={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></label>
    <button className="btn primary" style={{ minHeight: 44 }} disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi đơn'}</button>
  </form>;
}

function AdjustmentForm({ initial, done }) {
  const today = localIsoDate();
  const [f, setF] = useState({
    work_date: initial?.work_date || today,
    requested_check_in: initial?.requested_check_in || '08:00',
    requested_check_out: initial?.requested_check_out || '17:30',
    reason: ''
  });
  const [error, setError] = useState(''), [busy, setBusy] = useState(false);
  const submit = async e => {
    e.preventDefault();
    setError('');
    if (!isValidDate(f.work_date)) { setError('Ngày cần giải trình không hợp lệ.'); return; }
    if (!isValidTime(f.requested_check_in) || !isValidTime(f.requested_check_out)) { setError('Giờ vào hoặc giờ ra không hợp lệ.'); return; }
    if (f.requested_check_out <= f.requested_check_in) { setError('Giờ ra phải sau giờ vào.'); return; }
    if (String(f.reason || '').trim().length < 3) { setError('Lý do phải có ít nhất 3 ký tự.'); return; }
    setBusy(true);
    try { await api('/attendance/adjustments', { method: 'POST', body: JSON.stringify(f) }); done('Đã gửi đơn giải trình chấm công.'); }
    catch (ex) { setError(ex.message || 'Không thể gửi giải trình.'); }
    finally { setBusy(false); }
  };
  return <form className="form-stack" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Ngày cần giải trình<input type="date" required value={f.work_date} onChange={e => setF({ ...f, work_date: e.target.value })} /></label>
    <div className="two-col">
      <label>Giờ vào thực tế<input type="time" required value={f.requested_check_in} onChange={e => setF({ ...f, requested_check_in: e.target.value })} /></label>
      <label>Giờ ra thực tế<input type="time" required value={f.requested_check_out} onChange={e => setF({ ...f, requested_check_out: e.target.value })} /></label>
    </div>
    <label>Lý do<textarea required rows={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="VD: Quên chấm công sáng / đi gặp khách hàng..." /></label>
    <button className="btn primary" style={{ minHeight: 44 }} disabled={busy}>{busy ? 'Đang gửi...' : 'Gửi giải trình'}</button>
  </form>;
}
