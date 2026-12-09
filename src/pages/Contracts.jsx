import { useEffect, useMemo, useState } from 'react';
import { Ban, FileSignature, Pencil, RefreshCw, Save, Search, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Empty, Loading, Modal, PageHeader, Toast } from '../components/ui';
import { fmtDate, money } from '../lib/format';
import { useAuth } from '../hooks/useAuth';
import MoneyInput from '../components/MoneyInput';
import { isValidDate, isValidNumber } from '../lib/validation';

function addOneDay(dateStr) {
  if (!isValidDate(dateStr)) return new Date().toISOString().slice(0, 10);
  const dt = new Date(`${dateStr}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + 1);
  return dt.toISOString().slice(0, 10);
}

function addOneYearMinusOneDay(startStr) {
  if (!isValidDate(startStr)) return '';
  const dt = new Date(`${startStr}T00:00:00Z`);
  dt.setUTCFullYear(dt.getUTCFullYear() + 1);
  dt.setUTCDate(dt.getUTCDate() - 1);
  return dt.toISOString().slice(0, 10);
}

export default function Contracts() {
  const { has } = useAuth();
  const canManage = has('contract.manage');
  const [d, setD] = useState(null);
  const [types, setTypes] = useState([]);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [modal, setModal] = useState(null); // { kind: 'create' | 'edit' | 'renew' | 'terminate', item?: object }
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const notify = (message, type = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 4000);
  };

  const load = () => Promise.all([api('/contracts'), api('/contracts/types')])
    .then(([a, b]) => {
      setError('');
      setD(a);
      setTypes(b.items || []);
    })
    .catch(err => setError(err.message || 'Không thể tải danh sách hợp đồng.'));

  useEffect(() => { load(); }, []);

  const items = useMemo(() => !d ? [] : (d.items || []).filter(c => {
    const hay = `${c.employee?.full_name || ''} ${c.employee?.employee_code || ''} ${c.contract_no || ''} ${c.contract_type_name || ''}`.toLowerCase();
    return (!q || hay.includes(q.toLowerCase())) && (!status || c.status === status);
  }), [d, q, status]);

  const removeContract = async c => {
    if (!window.confirm(`Xóa hợp đồng ${c.contract_no || `#${c.id}`} của ${c.employee?.full_name || `NV #${c.employee_id}`}?`)) return;
    try {
      await api(`/contracts/${encodeURIComponent(c.id ?? c._id)}`, { method: 'DELETE' });
      notify('Đã xóa hợp đồng.');
      load();
    } catch (err) {
      notify(err.message || 'Không thể xóa hợp đồng.', 'error');
    }
  };

  if (error && !d) return <section className="card" style={{ padding: 24 }}><Empty title="Không thể tải hợp đồng" detail={error} /></section>;
  if (!d) return <Loading />;

  return <>
    <PageHeader
      eyebrow="HỢP ĐỒNG"
      title="Quản lý hợp đồng"
      subtitle="Theo dõi loại hợp đồng, thời hạn, gia hạn, chấm dứt, mức lương và trạng thái hiệu lực."
      actions={canManage && <button type="button" className="btn primary" onClick={() => setModal({ kind: 'create' })}><FileSignature size={17} /> Thêm hợp đồng</button>}
    />
    <Toast toast={toast} onClose={() => setToast(null)} />

    <section className="card filter-card page-filter-card">
      <div className="filters contract-filters">
        <label className="search-box">
          <Search size={17} />
          <input value={q} onChange={e => setQ(e.target.value)} placeholder="Tên nhân viên, mã NV, số hợp đồng..." />
        </label>
        <select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Tất cả trạng thái</option>
          <option value="draft">Nháp</option>
          <option value="active">Hiệu lực</option>
          <option value="expired">Hết hạn</option>
          <option value="terminated">Chấm dứt</option>
          <option value="cancelled">Đã hủy</option>
        </select>
      </div>
    </section>

    <section className="card data-card">
      <div className="card-head"><div><h3>Danh sách hợp đồng</h3><p>{items.length} hợp đồng</p></div></div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Nhân viên</th>
              <th>Số hợp đồng</th>
              <th>Loại hợp đồng</th>
              <th>Thời hạn</th>
              <th>Lương cơ bản</th>
              <th>Trạng thái</th>
              {canManage && <th className="actions-col">Thao tác</th>}
            </tr>
          </thead>
          <tbody>
            {items.map(c => <tr key={c.id ?? c._id}>
              <td>
                <strong>{c.employee?.full_name || `NV #${c.employee_id}`}</strong>
                <small className="block">{c.employee?.employee_code || '—'}</small>
              </td>
              <td>
                {c.contract_no || '—'}
                {c.renewed_from_contract_id ? <small className="block">Gia hạn từ HĐ #{c.renewed_from_contract_id}</small> : null}
              </td>
              <td>{c.contract_type_name || '—'}</td>
              <td>{fmtDate(c.start_date)} {c.end_date ? `→ ${fmtDate(c.end_date)}` : '→ Không thời hạn'}</td>
              <td>{c.base_salary ? money(c.base_salary) : '—'}</td>
              <td>
                <Badge value={c.status} />
                {c.termination_reason ? <small className="block" style={{ marginTop: 4, color: 'var(--muted)' }}>{c.termination_reason}</small> : null}
              </td>
              {canManage && <td>
                <div className="row-actions">
                  {(() => {
                    const today = new Date().toISOString().slice(0, 10);
                    const canRenew = c.can_renew !== undefined
                      ? Boolean(c.can_renew)
                      : (!c.renewed_to_contract_id && (c.status === 'expired' || (c.status === 'active' && Boolean(c.end_date) && today >= String(c.end_date).slice(0, 10))));
                    const renewTip = c.renewed_to_contract_id
                      ? 'Hợp đồng này đã được gia hạn'
                      : canRenew
                        ? 'Gia hạn hợp đồng'
                        : 'Chỉ được gia hạn khi hợp đồng đã hết hạn';
                    return <button type="button" className="icon-button small" disabled={!canRenew} title={renewTip} aria-label={renewTip} onClick={() => setModal({ kind: 'renew', item: c })}><RefreshCw size={15} /></button>;
                  })()}
                  <button type="button" className="icon-button small" title="Sửa hợp đồng" aria-label="Sửa hợp đồng" onClick={() => setModal({ kind: 'edit', item: c })}><Pencil size={15} /></button>
                  {['active', 'draft'].includes(c.status) && (
                    <button type="button" className="icon-button small" title="Chấm dứt hợp đồng" aria-label="Chấm dứt hợp đồng" onClick={() => setModal({ kind: 'terminate', item: c })}><Ban size={15} /></button>
                  )}
                  <button type="button" className="icon-button small danger-icon" title="Xóa hợp đồng" aria-label="Xóa hợp đồng" onClick={() => removeContract(c)}><Trash2 size={15} /></button>
                </div>
              </td>}
            </tr>)}
          </tbody>
        </table>
        {!items.length && <Empty title="Chưa có hợp đồng chi tiết" detail="Tạo hợp đồng để theo dõi thời hạn, lương và tình trạng hiệu lực." />}
      </div>
    </section>

    <Modal
      open={modal?.kind === 'create' || modal?.kind === 'edit'}
      onClose={() => setModal(null)}
      title={modal?.kind === 'edit' ? `Chỉnh sửa hợp đồng ${modal.item?.contract_no || `#${modal.item?.id}`}` : 'Thêm hợp đồng lao động'}
    >
      {(modal?.kind === 'create' || modal?.kind === 'edit') && (
        <ContractForm
          types={types}
          initial={modal.kind === 'edit' ? modal.item : null}
          onCancel={() => setModal(null)}
          done={msg => { setModal(null); notify(msg); load(); }}
        />
      )}
    </Modal>

    <Modal
      open={modal?.kind === 'renew'}
      onClose={() => setModal(null)}
      title={modal?.item ? `Gia hạn hợp đồng — ${modal.item.employee?.full_name || `NV #${modal.item.employee_id}`}` : 'Gia hạn hợp đồng'}
    >
      {modal?.kind === 'renew' && modal.item && (
        <RenewContractForm
          contract={modal.item}
          types={types}
          onCancel={() => setModal(null)}
          done={msg => { setModal(null); notify(msg); load(); }}
        />
      )}
    </Modal>

    <Modal
      open={modal?.kind === 'terminate'}
      onClose={() => setModal(null)}
      title={modal?.item ? `Chấm dứt hợp đồng — ${modal.item.contract_no || `#${modal.item.id}`}` : 'Chấm dứt hợp đồng'}
    >
      {modal?.kind === 'terminate' && modal.item && (
        <TerminateContractForm
          contract={modal.item}
          onCancel={() => setModal(null)}
          done={msg => { setModal(null); notify(msg); load(); }}
        />
      )}
    </Modal>
  </>;
}

function ContractForm({ types, initial, onCancel, done }) {
  const isEdit = Boolean(initial);
  const [emps, setEmps] = useState([]);
  const [f, setF] = useState(() => ({
    employee_id: initial?.employee_id ? String(initial.employee_id) : '',
    contract_type_id: initial?.contract_type_id ? String(initial.contract_type_id) : String(types[0]?.id ?? types[0]?._id ?? ''),
    contract_no: initial?.contract_no || '',
    signed_date: initial?.signed_date || '',
    start_date: initial?.start_date || '',
    end_date: initial?.end_date || '',
    base_salary: initial?.base_salary ?? '',
    allowance_amount: initial?.allowance_amount ?? '',
    status: initial?.status || 'active',
    note: initial?.note || ''
  }));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isEdit) api('/employees?limit=200').then(r => setEmps(r.items || []));
  }, [isEdit]);

  useEffect(() => {
    if (!f.contract_type_id && types[0]) {
      setF(x => ({ ...x, contract_type_id: String(types[0].id ?? types[0]._id ?? '') }));
    }
  }, [types]);

  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const submit = async e => {
    e.preventDefault();
    setError('');
    if ((!isEdit && !f.employee_id) || !f.contract_type_id) {
      setError('Vui lòng chọn nhân viên và loại hợp đồng.');
      return;
    }
    if (!isValidDate(f.start_date)) {
      setError('Ngày bắt đầu hợp đồng không hợp lệ.');
      return;
    }
    if (f.end_date && (!isValidDate(f.end_date) || f.end_date < f.start_date)) {
      setError('Ngày kết thúc phải hợp lệ và sau hoặc bằng ngày bắt đầu.');
      return;
    }
    if (f.signed_date && (!isValidDate(f.signed_date) || (f.end_date && f.signed_date > f.end_date))) {
      setError('Ngày ký hợp đồng không hợp lệ.');
      return;
    }
    if (['base_salary', 'allowance_amount'].some(key => f[key] !== '' && !isValidNumber(f[key], { min: 0, max: 1_000_000_000_000 }))) {
      setError('Lương và phụ cấp phải là số không âm hợp lệ.');
      return;
    }
    setBusy(true);
    try {
      if (isEdit) {
        await api(`/contracts/${encodeURIComponent(initial.id ?? initial._id)}`, { method: 'PUT', body: JSON.stringify(f) });
        done('Đã cập nhật hợp đồng.');
      } else {
        await api('/contracts', { method: 'POST', body: JSON.stringify(f) });
        done('Đã tạo hợp đồng lao động mới.');
      }
    } catch (err) {
      setError(err.message || 'Không thể lưu hợp đồng.');
    } finally {
      setBusy(false);
    }
  };

  return <form className="form-stack modal-form" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    {isEdit ? (
      <div className="payroll-policy-note" style={{ margin: 0 }}>
        <span>Nhân viên: <strong>{initial.employee?.full_name || `NV #${initial.employee_id}`}</strong> ({initial.employee?.employee_code || '—'})</span>
      </div>
    ) : (
      <label>
        Nhân viên <b>*</b>
        <select required value={f.employee_id} onChange={e => set('employee_id', e.target.value)}>
          <option value="">-- Chọn nhân viên --</option>
          {emps.map(x => <option key={x.id ?? x._id} value={x.id ?? x._id}>{x.employee_code} · {x.full_name}</option>)}
        </select>
      </label>
    )}
    <div className="two-col">
      <label>
        Loại hợp đồng <b>*</b>
        <select required value={f.contract_type_id} onChange={e => set('contract_type_id', e.target.value)}>
          <option value="">-- Chọn loại --</option>
          {types.map(x => <option value={x.id ?? x._id} key={x.id ?? x._id}>{x.contract_type_name}</option>)}
        </select>
      </label>
      <label>
        Số hợp đồng
        <input value={f.contract_no} onChange={e => set('contract_no', e.target.value)} placeholder="Ví dụ: HĐLĐ-001/2026" />
      </label>
    </div>
    <div className="two-col">
      <label>Ngày ký<input type="date" value={f.signed_date} onChange={e => set('signed_date', e.target.value)} /></label>
      <label>Ngày bắt đầu <b>*</b><input required type="date" value={f.start_date} onChange={e => set('start_date', e.target.value)} /></label>
    </div>
    <div className="two-col">
      <label>Ngày kết thúc<input type="date" value={f.end_date} onChange={e => set('end_date', e.target.value)} /></label>
      <label>Lương cơ bản<MoneyInput suffix="₫" emptyValue={0} value={f.base_salary} onChange={v => set('base_salary', v)} onNegative={() => setError('Lương cơ bản không được là số âm.')} /></label>
    </div>
    <div className="two-col">
      <label>Phụ cấp<MoneyInput suffix="₫" emptyValue={0} value={f.allowance_amount} onChange={v => set('allowance_amount', v)} onNegative={() => setError('Phụ cấp không được là số âm.')} /></label>
      <label>
        Trạng thái
        <select value={f.status} onChange={e => set('status', e.target.value)}>
          <option value="draft">Nháp</option>
          <option value="active">Hiệu lực</option>
          <option value="expired">Hết hạn</option>
          <option value="terminated">Chấm dứt</option>
          <option value="cancelled">Đã hủy</option>
        </select>
      </label>
    </div>
    <label>Ghi chú<textarea rows="3" value={f.note} onChange={e => set('note', e.target.value)} /></label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button>
      <button type="submit" className="btn primary" disabled={busy}><Save size={16} /> {busy ? 'Đang lưu...' : (isEdit ? 'Lưu thay đổi' : 'Lưu hợp đồng')}</button>
    </div>
  </form>;
}

function RenewContractForm({ contract, types, onCancel, done }) {
  const defaultStart = addOneDay(contract.end_date || contract.start_date);
  const [f, setF] = useState({
    contract_type_id: String(contract.contract_type_id || types[0]?.id || ''),
    contract_no: contract.contract_no ? `${contract.contract_no}-GH` : '',
    signed_date: new Date().toISOString().slice(0, 10),
    start_date: defaultStart,
    end_date: addOneYearMinusOneDay(defaultStart),
    base_salary: contract.base_salary ?? 0,
    allowance_amount: contract.allowance_amount ?? 0,
    note: `Gia hạn từ hợp đồng ${contract.contract_no || `#${contract.id}`}`
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const submit = async e => {
    e.preventDefault();
    setError('');
    if (!f.contract_type_id) { setError('Vui lòng chọn loại hợp đồng.'); return; }
    if (!isValidDate(f.start_date)) { setError('Ngày bắt đầu gia hạn không hợp lệ.'); return; }
    if (f.end_date && (!isValidDate(f.end_date) || f.end_date < f.start_date)) {
      setError('Ngày kết thúc phải sau hoặc bằng ngày bắt đầu.');
      return;
    }
    setBusy(true);
    try {
      await api(`/contracts/${encodeURIComponent(contract.id ?? contract._id)}/renew`, { method: 'POST', body: JSON.stringify(f) });
      done('Đã gia hạn hợp đồng và lưu lịch sử hợp đồng cũ.');
    } catch (err) {
      setError(err.message || 'Không thể gia hạn hợp đồng.');
    } finally {
      setBusy(false);
    }
  };

  return <form className="form-stack modal-form" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <div className="payroll-policy-note" style={{ margin: 0 }}>
      <span>Hợp đồng cũ (<strong>{contract.contract_no || `#${contract.id}`}</strong>) sẽ tự chuyển sang <strong>Hết hạn</strong> để giữ lịch sử, và tạo hợp đồng mới có hiệu lực ngay.</span>
    </div>
    <div className="two-col">
      <label>
        Loại hợp đồng mới <b>*</b>
        <select required value={f.contract_type_id} onChange={e => set('contract_type_id', e.target.value)}>
          <option value="">-- Chọn loại --</option>
          {types.map(x => <option value={x.id ?? x._id} key={x.id ?? x._id}>{x.contract_type_name}</option>)}
        </select>
      </label>
      <label>Số hợp đồng mới<input value={f.contract_no} onChange={e => set('contract_no', e.target.value)} placeholder="VD: HĐLĐ-002/2027" /></label>
    </div>
    <div className="two-col">
      <label>Ngày ký<input type="date" value={f.signed_date} onChange={e => set('signed_date', e.target.value)} /></label>
      <label>Ngày bắt đầu mới <b>*</b><input required type="date" value={f.start_date} onChange={e => set('start_date', e.target.value)} /></label>
    </div>
    <div className="two-col">
      <label>Ngày kết thúc mới (trống = không thời hạn)<input type="date" value={f.end_date} onChange={e => set('end_date', e.target.value)} /></label>
      <label>Lương cơ bản mới<MoneyInput suffix="₫" emptyValue={0} value={f.base_salary} onChange={v => set('base_salary', v)} onNegative={() => setError('Lương không được âm.')} /></label>
    </div>
    <label>Phụ cấp mới<MoneyInput suffix="₫" emptyValue={0} value={f.allowance_amount} onChange={v => set('allowance_amount', v)} onNegative={() => setError('Phụ cấp không được âm.')} /></label>
    <label>Ghi chú gia hạn<textarea rows="2" value={f.note} onChange={e => set('note', e.target.value)} /></label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button>
      <button type="submit" className="btn primary" disabled={busy}><RefreshCw size={15} /> {busy ? 'Đang gia hạn...' : 'Xác nhận gia hạn'}</button>
    </div>
  </form>;
}

function TerminateContractForm({ contract, onCancel, done }) {
  const [terminatedDate, setTerminatedDate] = useState(new Date().toISOString().slice(0, 10));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault();
    setError('');
    if (!isValidDate(terminatedDate)) { setError('Ngày chấm dứt không hợp lệ.'); return; }
    if (reason.trim().length < 3) { setError('Vui lòng nhập lý do chấm dứt (tối thiểu 3 ký tự).'); return; }
    setBusy(true);
    try {
      await api(`/contracts/${encodeURIComponent(contract.id ?? contract._id)}/terminate`, {
        method: 'POST',
        body: JSON.stringify({ terminated_date: terminatedDate, reason: reason.trim() })
      });
      done('Đã chấm dứt hợp đồng.');
    } catch (err) {
      setError(err.message || 'Không thể chấm dứt hợp đồng.');
    } finally {
      setBusy(false);
    }
  };

  return <form className="form-stack modal-form" onSubmit={submit}>
    {error && <div className="form-error" role="alert">{error}</div>}
    <label>Ngày chấm dứt hiệu lực <b>*</b><input required type="date" value={terminatedDate} onChange={e => setTerminatedDate(e.target.value)} /></label>
    <label>Lý do chấm dứt <b>*</b><textarea required rows="3" value={reason} onChange={e => setReason(e.target.value)} placeholder="VD: Thỏa thuận chấm dứt hợp đồng trước thời hạn..." /></label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button>
      <button type="submit" className="btn danger" disabled={busy}><Ban size={15} /> {busy ? 'Đang xử lý...' : 'Xác nhận chấm dứt'}</button>
    </div>
  </form>;
}
