import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase, CalendarCheck2, CalendarDays, CalendarOff, Clock3, Edit3, FileText,
  KeyRound, Mail, MapPin, Phone, Plus, QrCode, Send, ShieldCheck, Trash2, UserRound, WalletCards
} from 'lucide-react';
import { api, qs } from '../lib/api';
import { Badge, Empty, Loading, Modal, PageHeader, Toast } from '../components/ui';
import { fmtDate, initials, money } from '../lib/format';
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
  const [openBadge, setOpenBadge] = useState(false);
  const [openLeave, setOpenLeave] = useState(false);
  const [openAdj, setOpenAdj] = useState(false);
  const [adjPrefill, setAdjPrefill] = useState(null);
  const [selectedPayslip, setSelectedPayslip] = useState(null);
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
  const totalWorkedHours = attRecords.reduce((sum, r) => sum + Number(r.worked_hours || 0), 0);
  const pendingRequestsCount =
    leaveReqs.filter(r => r.status === 'pending').length +
    (att?.adjustments || []).filter(a => a.status === 'pending').length +
    (d.requests || []).filter(r => r.status === 'pending').length;

  const cancelLeaveReq = async id => {
    if (!confirm('Hủy đơn xin nghỉ / OT đang chờ duyệt này?')) return;
    try {
      await api(`/leave/requests/${id}`, { method: 'DELETE' });
      notify('Đã hủy đơn thành công.');
      await load();
    } catch (ex) {
      notify(ex.message || 'Không thể hủy đơn.', 'error');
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
        <button className="btn ghost" onClick={() => setOpenBadge(true)}><QrCode size={17} /> Bảng tên QR</button>
        <button className="btn ghost" onClick={() => setOpenAdj(true)}><Edit3 size={17} /> Giải trình công</button>
        <button className="btn ghost" onClick={() => setOpenProfileReq(true)}><Send size={17} /> Cập nhật hồ sơ</button>
        <button className="btn primary" onClick={() => setOpenLeave(true)}><CalendarOff size={17} /> Xin nghỉ / OT</button>
      </>}
    />

    <section className="self-hero card">
      <div className="profile-avatar">{initials(e.full_name)}</div>
      <div style={{ flex: 1 }}>
        <h2>{e.full_name}</h2>
        <p>{e.employee_code} · {e.position_name || '—'} · {e.department_name || '—'} · {e.branch_name || '—'}</p>
        <div className="self-badges-row">
          <Badge value={e.employment_status} />
          {todayRec
            ? <span className="badge success">Hôm nay: Vào {todayRec.check_in_label || '—'} · Ra {todayRec.check_out_label || 'Chưa'}</span>
            : <span className="badge warning">Hôm nay: Chưa có dữ liệu chấm công</span>}
          {att?.leaveBalance && <span className="badge neutral">
            Phép năm còn: {att.leaveBalance.remaining_annual}/{att.leaveBalance.annual_quota} ngày
          </span>}
        </div>
      </div>
    </section>

    <div className="self-stats-grid">
      <div className="stat-card">
        <span className="stat-icon"><CalendarCheck2 size={20} /></span>
        <div>
          <span className="stat-label">Công tháng {String(month).padStart(2, '0')}/{year}</span>
          <strong className="stat-value">{tsRow ? `${tsRow.payable_work_days}/${att?.standardWorkDays || 26}` : attRecords.length}</strong>
          <small className="stat-detail">
            {tsRow?.unpaid_leave_days > 0
              ? `Nghỉ không phép (lương): ${tsRow.unpaid_leave_days} ngày`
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
            <button type="button" className="link-btn" onClick={() => setOpenAdj(true)}>Giải trình công</button>
          </div>
        </div>
        <div className="simple-list">
          {attRecords.slice(0, 8).map(r => <div key={r.id}>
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
          <div><h3>Phiếu lương của tôi</h3><p>{payslips.length} kỳ lương · Bấm để xem chi tiết</p></div>
        </div>
        <div className="simple-list">
          {payslips.slice(0, 6).map(p => <button type="button" className="payslip-row-btn" key={p.id || p._id} onClick={() => setSelectedPayslip(p)}>
            <span>
              <strong>{p.salary_name || (p.salary_month ? `Kỳ lương tháng ${String(p.salary_month).padStart(2, '0')}/${p.salary_year}` : `Kỳ lương #${p.payroll_period_id}`)} · {p.actual_work_days ?? 0}/{p.standard_work_days ?? 26} công</strong>
              <small>Gross: {money(p.gross_salary)} · Khấu trừ: {money(p.total_deduction)}</small>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <strong style={{ color: 'var(--green)' }}>{money(p.net_salary)}</strong>
              <small style={{ color: 'var(--primary)' }}>Xem chi tiết →</small>
            </span>
          </button>)}
          {!payslips.length && <Empty title="Chưa có kỳ lương" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Đơn nghỉ phép, OT &amp; Giải trình</h3><p>{leaveReqs.length + (att?.adjustments?.length || 0)} đơn đã gửi</p></div>
          <button type="button" className="link-btn" onClick={() => setTab('requests')}>Xem tất cả</button>
        </div>
        <div className="request-list">
          {leaveReqs.slice(0, 5).map(r => <div key={`lv-${r.id}`}>
            <span className="request-icon"><CalendarOff size={18} /></span>
            <span><strong>{r.leave_name}</strong><small>{fmtDate(r.start_date)} · {r.reason}</small></span>
            <Badge value={r.status} />
          </div>)}
          {(att?.adjustments || []).slice(0, 5).map(a => <div key={`adj-${a.id}`}>
            <span className="request-icon"><Clock3 size={18} /></span>
            <span><strong>Giải trình {fmtDate(a.work_date)}</strong><small>{a.requested_check_in}–{a.requested_check_out} · {a.reason}</small></span>
            <Badge value={a.status} />
          </div>)}
          {!leaveReqs.length && !(att?.adjustments || []).length && <Empty title="Chưa có đơn từ" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3>Thông tin liên hệ</h3><p>Dữ liệu đang được HR quản lý</p></div></div>
        <div className="detail-grid one">
          <Info icon={Phone} label="Số điện thoại" value={e.phone} />
          <Info icon={Mail} label="Email" value={e.email} />
          <Info icon={MapPin} label="Nơi ở hiện tại" value={e.current_address} />
          <Info icon={MapPin} label="Địa chỉ thường trú" value={e.permanent_address} />
        </div>
      </section>
    </div>}

    {tab === 'calendar' && <section className="card">
      <div className="card-head">
        <div>
          <h3>Lịch chấm công tháng {String(month).padStart(2, '0')}/{year}</h3>
          <p>Theo dõi ngày công đi làm, đi muộn, nghỉ phép hưởng lương, nghỉ không phép (lương) và ngày lễ</p>
        </div>
        <div className="page-actions">
          <select value={month} onChange={ev => setMonth(Number(ev.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map(m => <option key={m} value={m}>Tháng {m}</option>)}
          </select>
          <select value={year} onChange={ev => setYear(Number(ev.target.value))}>
            {[year - 1, year, year + 1].map(y => <option key={y} value={y}>Năm {y}</option>)}
          </select>
          <button type="button" className="btn ghost small" onClick={() => { setAdjPrefill(null); setOpenAdj(true); }}><Edit3 size={14} /> Giải trình công</button>
        </div>
      </div>
      {tsRow
        ? <TimesheetCalendar
            row={tsRow}
            month={month}
            year={year}
            daysInMonth={att?.daysInMonth || 30}
            standardWorkDays={att?.standardWorkDays || 26}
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
          <button type="button" className="btn primary small" onClick={() => setOpenLeave(true)}><Plus size={14} /> Tạo đơn mới</button>
        </div>
        <div className="request-list">
          {leaveReqs.map(r => <div key={`lv-all-${r.id}`}>
            <span className="request-icon"><CalendarOff size={18} /></span>
            <span>
              <strong>{r.leave_name}</strong>
              <small>{fmtDate(r.start_date)}{r.end_date && r.end_date !== r.start_date ? ` → ${fmtDate(r.end_date)}` : ''} · {r.reason}</small>
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Badge value={r.status} />
              {r.status === 'pending' && <button type="button" className="icon-button danger" title="Hủy đơn" onClick={() => cancelLeaveReq(r.id)}><Trash2 size={14} /></button>}
            </div>
          </div>)}
          {!leaveReqs.length && <Empty title="Chưa có đơn nghỉ phép hoặc OT" />}
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <div><h3>Giải trình chấm công &amp; Cập nhật hồ sơ</h3><p>{(att?.adjustments?.length || 0) + (d.requests?.length || 0)} yêu cầu</p></div>
          <button type="button" className="btn ghost small" onClick={() => setOpenAdj(true)}><Edit3 size={14} /> Giải trình công</button>
        </div>
        <div className="request-list">
          {(att?.adjustments || []).map(a => <div key={`adj-all-${a.id}`}>
            <span className="request-icon"><Clock3 size={18} /></span>
            <span><strong>Giải trình {fmtDate(a.work_date)}</strong><small>{a.requested_check_in}–{a.requested_check_out} · {a.reason}</small></span>
            <Badge value={a.status} />
          </div>)}
          {(d.requests || []).map(r => <div key={`prof-all-${r.id}`}>
            <span className="request-icon"><ShieldCheck size={18} /></span>
            <span><strong>{fields.find(x => x[0] === (r.field_code || r.field_name))?.[1] || r.field_code || r.field_name}</strong><small>{r.old_value || '—'} → {r.new_value}</small></span>
            <Badge value={r.status} />
          </div>)}
          {!(att?.adjustments || []).length && !(d.requests || []).length && <Empty title="Chưa có giải trình hay yêu cầu hồ sơ" />}
        </div>
      </section>
    </div>}

    {tab === 'profile' && <div className="self-grid">
      <section className="card">
        <div className="card-head">
          <div><h3>Thông tin công việc &amp; Liên hệ</h3><p>Hồ sơ nhân sự tại T&amp;H 79</p></div>
          <button type="button" className="link-btn" onClick={() => setOpenProfileReq(true)}>Yêu cầu cập nhật</button>
        </div>
        <div className="detail-grid one">
          <Info icon={Briefcase} label="Mã nhân viên / Chức vụ" value={`${e.employee_code} · ${e.position_name || '—'}`} />
          <Info icon={MapPin} label="Chi nhánh / Phòng ban" value={`${e.branch_name || '—'} · ${e.department_name || '—'}`} />
          <Info icon={CalendarCheck2} label="Ngày nhận việc" value={fmtDate(e.join_date)} />
          <Info icon={Phone} label="Số điện thoại" value={e.phone} />
          <Info icon={Mail} label="Email" value={e.email} />
          <Info icon={MapPin} label="Nơi ở hiện tại" value={e.current_address} />
          <Info icon={MapPin} label="Địa chỉ thường trú" value={e.permanent_address} />
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3>Phiếu lương &amp; Hợp đồng</h3><p>{payslips.length} phiếu lương · {d.contracts.length} hợp đồng</p></div></div>
        <div className="simple-list">
          {payslips.map(p => <button type="button" className="payslip-row-btn" key={p.id || p._id} onClick={() => setSelectedPayslip(p)}>
            <span>
              <strong>{p.salary_name || (p.salary_month ? `Kỳ lương tháng ${String(p.salary_month).padStart(2, '0')}/${p.salary_year}` : `Kỳ lương #${p.payroll_period_id}`)} · {p.actual_work_days ?? 0}/{p.standard_work_days ?? 26} công</strong>
              <small>Gross: {money(p.gross_salary)} · Khấu trừ: {money(p.total_deduction)}</small>
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
              <strong style={{ color: 'var(--green)' }}>{money(p.net_salary)}</strong>
              <small style={{ color: 'var(--primary)' }}>Xem chi tiết →</small>
            </span>
          </button>)}
          {d.contracts.map(c => <div key={c.id}><span><strong>{c.contract_no || `Hợp đồng #${c.id}`}</strong><small>{fmtDate(c.start_date)} → {fmtDate(c.end_date)}</small></span><Badge value={c.status} /></div>)}
          {!payslips.length && !d.contracts.length && <Empty title="Chưa có phiếu lương hoặc hợp đồng" />}
        </div>
      </section>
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

function Info({ icon: Icon, label, value }) {
  return <div className="info-item"><span><Icon size={18} /></span><div><small>{label}</small><strong>{value || '—'}</strong></div></div>;
}

function RequestForm({ employee, done }) {
  const [f, setF] = useState({ field_name: 'phone', new_value: employee.phone || '', reason: '' });
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const change = key => setF({ ...f, field_name: key, new_value: employee[key] || '' });
  const submit = async e => {
    e.preventDefault();setError('');
    const value=String(f.new_value||'').trim();
    if(value.length<2||value.length>500){setError('Giá trị mới phải có từ 2 đến 500 ký tự.');return}
    if(f.field_name==='email'&&!isValidEmail(value)){setError('Email không đúng định dạng.');return}
    if(f.field_name==='phone'&&!isValidPhone(value)){setError('Số điện thoại không đúng định dạng.');return}
    setBusy(true);
    try{await api('/self-service/requests', { method: 'POST', body: JSON.stringify({...f,new_value:value}) });done()}
    catch(ex){setError(ex.message||'Không thể gửi yêu cầu.')}
    finally{setBusy(false)}
  };
  return <form className="form-stack" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <label>Thông tin muốn đổi<select value={f.field_name} onChange={e => change(e.target.value)}>{fields.map(x => <option value={x[0]} key={x[0]}>{x[1]}</option>)}</select></label>
    <label>Giá trị mới<textarea required minLength="2" maxLength="500" value={f.new_value} onChange={e => setF({ ...f, new_value: e.target.value })} /></label>
    <label>Lý do / ghi chú<textarea maxLength="1000" value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></label>
    <button className="btn primary" disabled={busy}>{busy?'Đang gửi...':'Gửi yêu cầu'}</button>
  </form>;
}

function SelfLeaveForm({ types, leaveBalance, done }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({ request_kind: 'leave', leave_type_id: types[0]?.id || 1, start_date: today, end_date: today, hours: 2, reason: '' });
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const submit = async e => {
    e.preventDefault();
    setError('');
    if(!isValidDate(f.start_date)||!isValidDate(f.request_kind==='overtime'?f.start_date:f.end_date)){setError('Ngày bắt đầu hoặc ngày kết thúc không hợp lệ.');return}
    if(f.start_date<today){setError('Không thể gửi đơn cho ngày trong quá khứ.');return}
    if(f.request_kind==='leave'&&f.end_date<f.start_date){setError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');return}
    if(f.request_kind==='overtime'&&(!isValidNumber(f.hours,{min:0.5,max:12})||Number(f.hours)*2%1!==0)){setError('Số giờ OT phải từ 0,5 đến 12 giờ và theo bước 0,5 giờ.');return}
    if(String(f.reason||'').trim().length<3){setError('Lý do phải có ít nhất 3 ký tự.');return}
    setBusy(true);
    try{await api('/leave/requests', { method: 'POST', body: JSON.stringify(f) });done(f.request_kind === 'overtime' ? 'Đã gửi đăng ký OT.' : 'Đã gửi đơn xin nghỉ phép.')}
    catch(ex){setError(ex.message||'Không thể gửi đơn.')}
    finally{setBusy(false)}
  };
  return <form className="form-stack" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <label>Loại đơn<select value={f.request_kind} onChange={e => setF({ ...f, request_kind: e.target.value })}><option value="leave">Đơn xin nghỉ phép</option><option value="overtime">Đăng ký tăng ca (OT)</option></select></label>
    {f.request_kind === 'leave' && leaveBalance && <div className={`leave-form-hint ${leaveBalance.is_probation || Number(leaveBalance.remaining_annual || 0) <= 0 ? 'warn' : 'info'}`}>
      {leaveBalance.is_probation
        ? <>Đang <b>thử việc</b>: chưa dùng được phép năm (nghỉ phép năm tính không lương; nghỉ ốm/thai sản theo BHXH; việc riêng Điều 115 vẫn hưởng lương).</>
        : <>Quỹ phép năm còn <b>{leaveBalance.remaining_annual}/{leaveBalance.annual_quota} ngày</b>{Number(leaveBalance.remaining_annual || 0) <= 0 ? ' (đã hết phép năm; nghỉ phép năm sẽ tính không lương)' : ' (nếu nghỉ vượt quỹ, phần vượt sẽ tự tách sang không lương)'}.</>}
    </div>}
    {f.request_kind === 'leave' && <label>Loại phép<select value={f.leave_type_id} onChange={e => setF({ ...f, leave_type_id: e.target.value })}>{types.map(t => <option key={t.id} value={t.id}>{t.leave_name}</option>)}</select></label>}
    <div className="two-col">
      <label>{f.request_kind === 'overtime' ? 'Ngày tăng ca' : 'Từ ngày'}<input type="date" min={today} required value={f.start_date} onChange={e => setF({ ...f, start_date: e.target.value, end_date: f.request_kind === 'overtime' ? e.target.value : (f.end_date < e.target.value ? e.target.value : f.end_date) })} /></label>
      {f.request_kind === 'leave'
        ? <label>Đến ngày<input type="date" min={f.start_date || today} required value={f.end_date} onChange={e => setF({ ...f, end_date: e.target.value })} /></label>
        : <label>Số giờ OT<input type="number" step="0.5" min="0.5" max="12" value={f.hours} onChange={e => setF({ ...f, hours: e.target.value })} /></label>}
    </div>
    <label>Lý do<textarea required rows={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></label>
    <button className="btn primary" disabled={busy}>{busy?'Đang gửi...':'Gửi đơn'}</button>
  </form>;
}

function AdjustmentForm({ initial, done }) {
  const today = new Date().toISOString().slice(0, 10);
  const [f, setF] = useState({
    work_date: initial?.work_date || today,
    requested_check_in: initial?.requested_check_in || '08:00',
    requested_check_out: initial?.requested_check_out || '17:30',
    reason: ''
  });
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const submit = async e => {
    e.preventDefault();
    setError('');
    if(!isValidDate(f.work_date)){setError('Ngày cần giải trình không hợp lệ.');return}
    if(!isValidTime(f.requested_check_in)||!isValidTime(f.requested_check_out)){setError('Giờ vào hoặc giờ ra không hợp lệ.');return}
    if(f.requested_check_out<=f.requested_check_in){setError('Giờ ra phải sau giờ vào.');return}
    if(String(f.reason||'').trim().length<3){setError('Lý do phải có ít nhất 3 ký tự.');return}
    setBusy(true);
    try{await api('/attendance/adjustments', { method: 'POST', body: JSON.stringify(f) });done('Đã gửi đơn giải trình chấm công.')}
    catch(ex){setError(ex.message||'Không thể gửi giải trình.')}
    finally{setBusy(false)}
  };
  return <form className="form-stack" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <label>Ngày cần giải trình<input type="date" required value={f.work_date} onChange={e => setF({ ...f, work_date: e.target.value })} /></label>
    <div className="two-col">
      <label>Giờ vào thực tế<input type="time" required value={f.requested_check_in} onChange={e => setF({ ...f, requested_check_in: e.target.value })} /></label>
      <label>Giờ ra thực tế<input type="time" required value={f.requested_check_out} onChange={e => setF({ ...f, requested_check_out: e.target.value })} /></label>
    </div>
    <label>Lý do<textarea required rows={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} placeholder="VD: Quên chấm công sáng / đi gặp khách hàng..." /></label>
    <button className="btn primary" disabled={busy}>{busy?'Đang gửi...':'Gửi giải trình'}</button>
  </form>;
}
