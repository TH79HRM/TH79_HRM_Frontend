import { useEffect, useState } from 'react';
import { CalendarOff, Check, Clock3, Download, Eye, Paperclip, ShieldCheck, Trash2, Users, X } from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Empty, Loading, Modal, PageHeader, Toast } from '../components/ui';
import { entityId, fmtDate } from '../lib/format';

const FIELD_LABELS = {
  phone: 'Số điện thoại',
  email: 'Email',
  current_address: 'Nơi ở hiện tại',
  permanent_address: 'Địa chỉ thường trú',
  professional_qualification: 'Trình độ chuyên môn',
  dependent_registration: 'Đăng ký người phụ thuộc'
};

function isSafeProofUrl(url) {
  if (typeof url !== 'string' || !url.trim()) return false;
  const trimmed = url.trim();
  return /^data:(image\/(png|jpeg|jpg|webp|gif)|application\/pdf);base64,/i.test(trimmed) ||
    /^https?:\/\//i.test(trimmed) ||
    trimmed.startsWith('/');
}

function isImageProof(url) {
  return typeof url === 'string' && (/^data:image\//i.test(url) || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(url));
}

export default function Requests() {
  const [tab, setTab] = useState('profile');
  const [profileReqs, setProfileReqs] = useState(null);
  const [leaveReqs, setLeaveReqs] = useState([]);
  const [adjReqs, setAdjReqs] = useState([]);
  const [proofPreview, setProofPreview] = useState(null);
  const [toast, setToast] = useState(null);

  const notify = (message, tone = 'success') => setToast({ message, tone, key: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  const load = async () => {
    const [p, l, a] = await Promise.all([
      api('/self-service/requests'),
      api('/leave/requests').catch(() => ({ items: [] })),
      api('/attendance/adjustments').catch(() => ({ items: [] }))
    ]);
    setProfileReqs(p.items || []);
    setLeaveReqs(l.items || []);
    setAdjReqs(a.items || []);
  };

  useEffect(() => {
    load().catch(e => notify(e.message, 'error'));
  }, []);

  if (!profileReqs) return <Loading />;

  const reviewProfile = async (id, status) => {
    try {
      await api(`/self-service/requests/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) });
      notify(status === 'approved' ? 'Đã duyệt yêu cầu hồ sơ.' : 'Đã từ chối yêu cầu.');
      await load();
    } catch (e) {
      notify(e.message || 'Không thể xử lý yêu cầu.', 'error');
    }
  };

  const reviewLeave = async (id, status) => {
    try {
      await api(`/leave/requests/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) });
      notify(status === 'approved' ? 'Đã duyệt đơn nghỉ phép / OT.' : 'Đã từ chối đơn.');
      await load();
    } catch (e) {
      notify(e.message || 'Không thể xử lý đơn nghỉ phép / OT.', 'error');
    }
  };

  const reviewAdj = async (id, status) => {
    try {
      await api(`/attendance/adjustments/${id}/review`, { method: 'POST', body: JSON.stringify({ status }) });
      notify(status === 'approved' ? 'Đã duyệt giải trình & cập nhật bảng công.' : 'Đã từ chối giải trình.');
      await load();
    } catch (e) {
      notify(e.message || 'Không thể xử lý đơn giải trình.', 'error');
    }
  };

  const deleteLeave = async r => {
    if (!window.confirm(`Xóa đơn ${r.leave_name} của ${r.employee_name || 'nhân viên'}?`)) return;
    try {
      await api(`/leave/requests/${r.id}`, { method: 'DELETE' });
      notify('Đã xóa đơn nghỉ phép / OT.');
      await load();
    } catch (e) { notify(e.message, 'error'); }
  };

  const pPending = profileReqs.filter(x => x.status === 'pending').length;
  const lPending = leaveReqs.filter(x => x.status === 'pending').length;
  const aPending = adjReqs.filter(x => x.status === 'pending').length;

  return <>
    {toast && <Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}
    <PageHeader
      title="Trung tâm duyệt yêu cầu nhân viên"
      subtitle="Phê duyệt yêu cầu cập nhật hồ sơ, đăng ký người phụ thuộc, đơn nghỉ phép / tăng ca (OT) và đơn giải trình chấm công."
    />

    <div className="attendance-tabs">
      <button type="button" className={tab === 'profile' ? 'active' : ''} onClick={() => setTab('profile')}>
        <ShieldCheck size={16} /> Cập nhật hồ sơ &amp; NPT {pPending > 0 && <em className="tab-pill">{pPending}</em>}
      </button>
      <button type="button" className={tab === 'leave' ? 'active' : ''} onClick={() => setTab('leave')}>
        <CalendarOff size={16} /> Nghỉ phép &amp; OT {lPending > 0 && <em className="tab-pill">{lPending}</em>}
      </button>
      <button type="button" className={tab === 'adjustment' ? 'active' : ''} onClick={() => setTab('adjustment')}>
        <Clock3 size={16} /> Giải trình công {aPending > 0 && <em className="tab-pill">{aPending}</em>}
      </button>
    </div>

    {tab === 'profile' && <section className="card">
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nhân viên</th><th>Trường dữ liệu</th><th>Giá trị hiện tại</th><th>Giá trị đề nghị / Minh chứng</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {profileReqs.map(r => {
              const reqId = entityId(r);
              const code = r.field_code || r.field_name;
              const isDependent = code === 'dependent_registration';
              const dep = r.dependent_info && typeof r.dependent_info === 'object' ? r.dependent_info : null;
              const hasProof = isSafeProofUrl(r.proof_data_url);
              const proofName = r.proof_file_name || `minh-chung-npt-${reqId || 'file'}`;

              return <tr key={reqId}>
                <td><strong>{r.employee_name}</strong></td>
                <td>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    {isDependent && <Users size={15} style={{ color: 'var(--primary)', flexShrink: 0 }} />}
                    <strong>{FIELD_LABELS[code] || code}</strong>
                  </span>
                </td>
                <td>{isDependent ? (r.old_value ? `${r.old_value} người phụ thuộc` : '—') : (r.old_value || '—')}</td>
                <td>
                  {isDependent && dep ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <strong>{dep.full_name || r.new_value}</strong>
                      <small style={{ color: 'var(--muted)', fontSize: 12 }}>
                        Quan hệ: <b>{dep.relationship || '—'}</b> · Năm sinh: <b>{dep.birth_year || '—'}</b> · CCCD/GKS: <b>{dep.id_number || '—'}</b>
                      </small>
                      {r.request_note && <small style={{ color: 'var(--muted)', fontSize: 12 }}>Ghi chú: {r.request_note}</small>}
                    </div>
                  ) : (
                    <div>
                      <div>{r.new_value}</div>
                      {r.request_note && <small className="block">Ghi chú: {r.request_note}</small>}
                    </div>
                  )}
                  {hasProof && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 6 }}>
                      <button
                        type="button"
                        className="btn ghost small"
                        style={{ minHeight: 36 }}
                        onClick={() => setProofPreview({ url: r.proof_data_url, name: proofName, employeeName: r.employee_name })}
                      >
                        <Eye size={14} /> Xem minh chứng
                      </button>
                      <a
                        href={r.proof_data_url}
                        download={proofName}
                        className="btn ghost small"
                        style={{ minHeight: 36 }}
                      >
                        <Download size={14} /> <Paperclip size={13} /> {r.proof_file_name || 'Tải minh chứng'}
                      </a>
                    </div>
                  )}
                </td>
                <td>
                  <Badge value={r.status} />
                  {r.status !== 'pending' && (r.reviewed_by_name || r.reviewed_at) && (
                    <small className="block leave-review-meta">
                      {r.status === 'approved' ? 'Duyệt' : 'Xử lý'} bởi <strong>{r.reviewed_by_name || 'Quản trị'}</strong>{r.reviewed_at ? ` · ${new Date(r.reviewed_at).toLocaleString('vi-VN')}` : ''}
                    </small>
                  )}
                  {r.review_note && <small className="block leave-review-note">Ghi chú: {r.review_note}</small>}
                </td>
                <td>{r.status === 'pending' && <div className="inline-actions">
                  <button type="button" className="icon-btn success" title="Duyệt yêu cầu" aria-label="Duyệt yêu cầu" onClick={() => reviewProfile(reqId, 'approved')}><Check size={17} /></button>
                  <button type="button" className="icon-btn danger" title="Từ chối yêu cầu" aria-label="Từ chối yêu cầu" onClick={() => reviewProfile(reqId, 'rejected')}><X size={17} /></button>
                </div>}</td>
              </tr>;
            })}
          </tbody>
        </table>
        {!profileReqs.length && <Empty title="Chưa có yêu cầu cập nhật hồ sơ" />}
      </div>
    </section>}

    {tab === 'leave' && <section className="card">
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nhân viên</th><th>Loại đơn</th><th>Thời gian</th><th>Số ngày / Giờ</th><th>Lý do</th><th>Trạng thái</th><th className="actions-col">Thao tác</th></tr></thead>
          <tbody>
            {leaveReqs.map(r => <tr key={entityId(r)}>
              <td><strong>{r.employee_name}</strong><small className="block">{r.employee_code}</small></td>
              <td>
                <strong>{r.leave_name}</strong>
                <small className="block">{r.request_kind === 'overtime' ? 'Tăng ca OT' : (Number(r.is_paid) === 1 ? 'Nghỉ có phép (hưởng lương)' : 'Nghỉ không lương')}</small>
              </td>
              <td>{fmtDate(r.start_date)}{r.end_date && r.end_date !== r.start_date ? ` → ${fmtDate(r.end_date)}` : ''}</td>
              <td><strong>{r.request_kind === 'overtime' ? `${r.hours} giờ` : `${r.total_days} ngày`}</strong></td>
              <td>{r.reason}</td>
              <td>
                <Badge value={r.status} />
                {r.status !== 'pending' && (r.reviewed_by_name || r.reviewed_at) && (
                  <small className="block leave-review-meta">
                    {r.status === 'approved' ? 'Duyệt' : r.status === 'rejected' ? 'Từ chối' : 'Xử lý'} bởi <strong>{r.reviewed_by_name || 'Quản trị'}</strong>{r.reviewed_at ? ` · ${new Date(r.reviewed_at).toLocaleString('vi-VN')}` : ''}
                  </small>
                )}
                {r.review_note && <small className="block leave-review-note">Ghi chú: {r.review_note}</small>}
              </td>
              <td>
                <div className="row-actions">
                  {r.status === 'pending' && <>
                    <button type="button" className="icon-btn success" title="Duyệt đơn" aria-label="Duyệt đơn" onClick={() => reviewLeave(entityId(r), 'approved')}><Check size={16} /></button>
                    <button type="button" className="icon-btn danger" title="Từ chối đơn" aria-label="Từ chối đơn" onClick={() => reviewLeave(entityId(r), 'rejected')}><X size={16} /></button>
                  </>}
                  <button type="button" className="icon-button small danger-icon" title="Xóa đơn" aria-label="Xóa đơn" onClick={() => deleteLeave(r)}><Trash2 size={15} /></button>
                </div>
              </td>
            </tr>)}
          </tbody>
        </table>
        {!leaveReqs.length && <Empty title="Chưa có đơn nghỉ phép hoặc tăng ca" />}
      </div>
    </section>}

    {tab === 'adjustment' && <section className="card">
      <div className="table-wrap">
        <table>
          <thead><tr><th>Nhân viên</th><th>Ngày công</th><th>Giờ đề nghị</th><th>Lý do</th><th>Trạng thái</th><th></th></tr></thead>
          <tbody>
            {adjReqs.map(r => <tr key={entityId(r)}>
              <td><strong>{r.employee_name}</strong><small className="block">{r.employee_code}</small></td>
              <td>{fmtDate(r.work_date)}</td>
              <td>{r.requested_check_in} – {r.requested_check_out}</td>
              <td>{r.reason}</td>
              <td>
                <Badge value={r.status} />
                {r.status !== 'pending' && (r.reviewed_by_name || r.reviewed_at) && (
                  <small className="block leave-review-meta">
                    {r.status === 'approved' ? 'Duyệt' : 'Từ chối'} bởi <strong>{r.reviewed_by_name || 'Quản trị'}</strong>{r.reviewed_at ? ` · ${new Date(r.reviewed_at).toLocaleString('vi-VN')}` : ''}
                  </small>
                )}
                {r.review_note && <small className="block leave-review-note">Ghi chú: {r.review_note}</small>}
              </td>
              <td>{r.status === 'pending' && <div className="inline-actions">
                <button type="button" className="icon-btn success" title="Duyệt giải trình" aria-label="Duyệt giải trình" onClick={() => reviewAdj(entityId(r), 'approved')}><Check size={17} /></button>
                <button type="button" className="icon-btn danger" title="Từ chối giải trình" aria-label="Từ chối giải trình" onClick={() => reviewAdj(entityId(r), 'rejected')}><X size={17} /></button>
              </div>}</td>
            </tr>)}
          </tbody>
        </table>
        {!adjReqs.length && <Empty title="Chưa có đơn giải trình công" />}
      </div>
    </section>}

    <Modal
      open={Boolean(proofPreview)}
      onClose={() => setProofPreview(null)}
      title={proofPreview ? `Minh chứng người phụ thuộc — ${proofPreview.employeeName || ''}` : 'Minh chứng'}
      wide
    >
      {proofPreview && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 13.5, wordBreak: 'break-word' }}>{proofPreview.name}</strong>
            <a href={proofPreview.url} download={proofPreview.name} className="btn primary small" style={{ minHeight: 40 }}>
              <Download size={14} /> Tải tệp xuống
            </a>
          </div>
          {isImageProof(proofPreview.url) ? (
            <div style={{ textAlign: 'center', background: 'var(--surface2)', borderRadius: 12, padding: 12, border: '1px solid var(--line)' }}>
              <img
                src={proofPreview.url}
                alt={proofPreview.name}
                style={{ maxWidth: '100%', maxHeight: '62vh', objectFit: 'contain', borderRadius: 8 }}
              />
            </div>
          ) : (
            <iframe
              src={proofPreview.url}
              title={proofPreview.name}
              style={{ width: '100%', height: '62vh', border: '1px solid var(--line)', borderRadius: 12, background: 'var(--surface2)' }}
            />
          )}
        </div>
      )}
    </Modal>
  </>;
}
