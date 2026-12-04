import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2, Eye, EyeOff, KeyRound, Loader2, LockKeyhole, LogOut,
  Save, ShieldCheck, Smartphone, UserRound
} from 'lucide-react';
import { api } from '../lib/api';
import { useAuth } from '../hooks/useAuth';
import { Modal, PageHeader, Toast } from '../components/ui';

function formatRoleLabel(user) {
  if (!user) return '—';
  if (user.isSuperAdmin || Number(user.is_super_admin) === 1) return 'Super Admin';
  if (Array.isArray(user.roles) && user.roles.length > 0) {
    const names = user.roles
      .map(r => (typeof r === 'string' ? r : (r?.role_name || r?.name || r?.role_code || '')))
      .filter(Boolean);
    if (names.length > 0) return names.join(', ');
  }
  return 'Nhân viên';
}

export default function ChangePassword() {
  const { user, setUser } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' });
  const [show, setShow] = useState({ current: false, next: false, confirm: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmLogoutOthers, setConfirmLogoutOthers] = useState(false);
  const [logoutOthersBusy, setLogoutOthersBusy] = useState(false);
  const [toast, setToast] = useState(null);

  const notify = (message, tone = 'success') => setToast({ message, tone, key: Date.now() });
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  const trimmedNew = form.new_password.trim();
  const trimmedConfirm = form.confirm_password.trim();
  const trimmedCurrent = form.current_password.trim();

  const rules = [
    { ok: trimmedNew.length >= 8 && trimmedNew.length <= 72, label: 'Độ dài từ 8 đến 72 ký tự' },
    { ok: Boolean(trimmedNew) && trimmedNew !== trimmedCurrent, label: 'Khác mật khẩu hiện tại' },
    { ok: Boolean(trimmedConfirm) && trimmedNew === trimmedConfirm, label: 'Khớp với mật khẩu xác nhận' }
  ];

  const trimField = key => setForm(prev => ({ ...prev, [key]: String(prev[key] || '').trim() }));

  const submit = async event => {
    event.preventDefault();
    if (busy) return;
    setError('');
    setSuccess('');

    const current_password = String(form.current_password || '').trim();
    const new_password = String(form.new_password || '').trim();
    const confirm_password = String(form.confirm_password || '').trim();
    setForm({ current_password, new_password, confirm_password });

    if (!current_password) {
      setError('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    if (new_password.length < 8 || new_password.length > 72) {
      setError('Mật khẩu mới phải có từ 8 đến 72 ký tự.');
      return;
    }
    if (current_password === new_password) {
      setError('Mật khẩu mới phải khác mật khẩu hiện tại.');
      return;
    }
    if (new_password !== confirm_password) {
      setError('Mật khẩu xác nhận không khớp.');
      return;
    }

    setBusy(true);
    try {
      const result = await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password, new_password })
      });
      if (result.user) {
        setUser(result.user);
      }
      setSuccess('Đổi mật khẩu thành công! Đang chuyển hướng...');
      setTimeout(() => navigate('/', { replace: true }), 450);
    } catch (ex) {
      setError(ex.message || 'Không thể đổi mật khẩu.');
    } finally {
      setBusy(false);
    }
  };

  const handleLogoutOthers = async () => {
    if (logoutOthersBusy) return;
    setLogoutOthersBusy(true);
    try {
      const result = await api('/auth/logout-others', { method: 'POST' });
      if (result?.user) setUser(result.user);
      setConfirmLogoutOthers(false);
      notify(result?.message || 'Đã đăng xuất tất cả thiết bị khác. Phiên hiện tại vẫn được giữ nguyên.');
    } catch (ex) {
      notify(ex.message || 'Không thể đăng xuất các thiết bị khác.', 'error');
    } finally {
      setLogoutOthersBusy(false);
    }
  };

  const accountLabel = user?.full_name || user?.username || 'Tài khoản hiện tại';
  const accountMeta = [user?.username, user?.email].filter(Boolean).join(' · ');
  const roleLabel = formatRoleLabel(user);

  return <>
    {toast && <Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={() => setToast(null)} />}

    <PageHeader
      eyebrow="BẢO MẬT TÀI KHOẢN"
      title="Đổi mật khẩu & Bảo mật thiết bị"
      subtitle="Đặt mật khẩu riêng tư, tối thiểu 8 ký tự và quản lý phiên đăng nhập trên các thiết bị khác."
    />

    <div className="change-password-layout" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <form className="card change-password-card" onSubmit={submit}>
        <div className="change-password-head">
          <span className="change-password-badge"><ShieldCheck size={20} /></span>
          <div>
            <h3>Cập nhật mật khẩu đăng nhập</h3>
            <p>Các phiên đăng nhập cũ sẽ tự động được làm mới sau khi lưu.</p>
          </div>
        </div>

        {error && <div className="form-error" role="alert">{error}</div>}
        {success && <div className="form-success" role="status"><CheckCircle2 size={16} /><span>{success}</span></div>}

        <div className="form-stack">
          <label>
            Mật khẩu hiện tại
            <div className="password-field-wrap">
              <LockKeyhole size={16} className="field-lead-icon" />
              <input
                type={show.current ? 'text' : 'password'}
                autoComplete="current-password"
                required
                placeholder="Nhập mật khẩu hiện tại"
                value={form.current_password}
                onChange={e => setForm({ ...form, current_password: e.target.value })}
                onBlur={() => trimField('current_password')}
              />
              <button type="button" className="password-eye-btn" onClick={() => setShow(s => ({ ...s, current: !s.current }))} aria-label="Hiện/ẩn mật khẩu hiện tại">
                {show.current ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <label>
            Mật khẩu mới
            <div className="password-field-wrap">
              <KeyRound size={16} className="field-lead-icon" />
              <input
                type={show.next ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                placeholder="Nhập mật khẩu mới (tối thiểu 8 ký tự)"
                value={form.new_password}
                onChange={e => setForm({ ...form, new_password: e.target.value })}
                onBlur={() => trimField('new_password')}
              />
              <button type="button" className="password-eye-btn" onClick={() => setShow(s => ({ ...s, next: !s.next }))} aria-label="Hiện/ẩn mật khẩu mới">
                {show.next ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>

          <label>
            Xác nhận mật khẩu mới
            <div className="password-field-wrap">
              <KeyRound size={16} className="field-lead-icon" />
              <input
                type={show.confirm ? 'text' : 'password'}
                autoComplete="new-password"
                minLength={8}
                maxLength={72}
                required
                placeholder="Nhập lại mật khẩu mới"
                value={form.confirm_password}
                onChange={e => setForm({ ...form, confirm_password: e.target.value })}
                onBlur={() => trimField('confirm_password')}
              />
              <button type="button" className="password-eye-btn" onClick={() => setShow(s => ({ ...s, confirm: !s.confirm }))} aria-label="Hiện/ẩn xác nhận mật khẩu">
                {show.confirm ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </label>
        </div>

        <ul className="password-rules">
          {rules.map(rule => (
            <li key={rule.label} className={rule.ok ? 'ok' : ''}>
              <CheckCircle2 size={14} />
              <span>{rule.label}</span>
            </li>
          ))}
        </ul>

        <div className="change-password-actions">
          <button type="submit" className="btn primary" style={{ minHeight: 44 }} disabled={busy}>
            {busy ? <Loader2 size={16} className="spin" /> : <Save size={16} />}
            <span>{busy ? 'Đang cập nhật...' : 'Đổi mật khẩu'}</span>
          </button>
        </div>
      </form>

      <section className="card change-password-card" aria-label="Phiên đăng nhập và bảo mật thiết bị">
        <div className="change-password-head">
          <span className="change-password-badge"><Smartphone size={20} /></span>
          <div>
            <h3>Phiên đăng nhập &amp; Bảo mật thiết bị</h3>
            <p>Kiểm soát quyền truy cập tài khoản của bạn trên mọi trình duyệt và thiết bị.</p>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
            padding: '12px 14px',
            borderRadius: 12,
            background: 'var(--surface2)',
            border: '1px solid var(--line)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}>
              <UserRound size={16} style={{ color: 'var(--primary)' }} />
              <strong>{accountLabel}</strong>
            </span>
            <span className="badge success">Phiên hiện tại đang hoạt động</span>
          </div>
          {accountMeta && <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Tài khoản: {accountMeta}</div>}
          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
            Vai trò: <strong style={{ color: 'var(--text)' }}>{roleLabel}</strong>
          </div>
        </div>

        <p style={{ margin: 0, fontSize: 13, color: 'var(--muted)', lineHeight: 1.55 }}>
          Nếu bạn từng đăng nhập trên máy tính công cộng hoặc thiết bị khác, hãy thu hồi ngay toàn bộ các phiên đó. Trình duyệt hiện tại vẫn tiếp tục hoạt động bình thường.
        </p>

        <div className="change-password-actions">
          <button
            type="button"
            className="btn danger"
            style={{ minHeight: 44 }}
            disabled={logoutOthersBusy}
            onClick={() => setConfirmLogoutOthers(true)}
          >
            <LogOut size={16} />
            <span>Đăng xuất tất cả thiết bị khác</span>
          </button>
        </div>
      </section>
    </div>

    <Modal
      open={confirmLogoutOthers}
      onClose={() => !logoutOthersBusy && setConfirmLogoutOthers(false)}
      title="Đăng xuất tất cả thiết bị khác?"
    >
      <div className="form-stack">
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.6, color: 'var(--text)' }}>
          Tất cả các trình duyệt và thiết bị khác đang đăng nhập bằng tài khoản <strong>{user?.username || accountLabel}</strong> sẽ bị đăng xuất ngay lập tức. Phiên hiện tại của bạn vẫn được giữ nguyên.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button
            type="button"
            className="btn ghost"
            style={{ minHeight: 44 }}
            disabled={logoutOthersBusy}
            onClick={() => setConfirmLogoutOthers(false)}
          >
            Hủy
          </button>
          <button
            type="button"
            className="btn danger"
            style={{ minHeight: 44 }}
            disabled={logoutOthersBusy}
            onClick={handleLogoutOthers}
          >
            {logoutOthersBusy ? <Loader2 size={16} className="spin" /> : <LogOut size={16} />}
            <span>{logoutOthersBusy ? 'Đang xử lý...' : 'Xác nhận đăng xuất'}</span>
          </button>
        </div>
      </div>
    </Modal>
  </>;
}
