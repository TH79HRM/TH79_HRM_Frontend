import { forwardRef, useEffect, useRef, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { fmtDate, money } from '../lib/format';
import { ADJUSTMENT_FIELD_LABELS, formatAdjustmentValue } from '../lib/payrollAdjustments';

const DEDUCTION_FIELDS = [
  'social_insurance_employee',
  'health_insurance_employee',
  'unemployment_insurance_employee',
  'personal_income_tax',
  'advance_deduction',
  'other_deduction'
];

export default function PayslipModal({ data, onClose, notify }) {
  const ref = useRef(null);
  const [pdfBlob, setPdfBlob] = useState(null);
  const [busy, setBusy] = useState(false);
  const [exportError, setExportError] = useState('');

  const preparePdf = async (isActive = () => true) => {
    if (!ref.current) {
      setExportError('Không tìm thấy nội dung phiếu lương để xuất PDF.');
      return;
    }
    setBusy(true);
    setPdfBlob(null);
    setExportError('');
    try {
      const blob = await createPayslipPdfBlob(ref.current);
      if (isActive()) setPdfBlob(blob);
    } catch (error) {
      if (isActive()) {
        const message = error.message || 'Không thể tạo PDF.';
        setExportError(message);
        notify?.(message, 'error');
      }
    } finally {
      if (isActive()) setBusy(false);
    }
  };

  useEffect(() => {
    if (!data) {
      setPdfBlob(null);
      setExportError('');
      return;
    }
    let active = true;
    const frame = requestAnimationFrame(() => preparePdf(() => active));
    return () => {
      active = false;
      cancelAnimationFrame(frame);
    };
  }, [data]);

  const downloadPdf = () => {
    if (!pdfBlob) {
      notify?.('PDF chưa sẵn sàng. Vui lòng đợi rồi thử lại.', 'error');
      return;
    }
    try {
      const url = URL.createObjectURL(pdfBlob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = payslipFilename(data);
      anchor.style.display = 'none';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      notify?.('Đã tải phiếu lương PDF (1 trang A4).');
    } catch (error) {
      notify?.(error.message || 'Không thể tải file PDF.', 'error');
    }
  };

  if (!data) return null;
  const print = () => window.print();

  return (
    <div className="payslip-overlay">
      <div className="payslip-shell">
        <div className="payslip-toolbar">
          <strong><FileText /> Phiếu lương</strong>
          <div>
            <button type="button" className="btn ghost" aria-label="In phiếu lương hoặc lưu PDF" onClick={print}>In / Lưu PDF</button>
            <button type="button" className="btn primary" aria-label="Tải phiếu lương PDF" disabled={busy || !pdfBlob} onClick={downloadPdf}>
              <Download /> {busy ? 'Đang chuẩn bị PDF...' : 'Tải PDF'}
            </button>
            <button type="button" className="icon-button" aria-label="Đóng phiếu lương" onClick={onClose}><X /></button>
          </div>
        </div>
        {(busy || exportError) && (
          <div className={`payslip-export-status ${exportError ? 'error' : ''}`} role={exportError ? 'alert' : 'status'}>
            <span>{exportError || 'Đang chuẩn bị PDF...'}</span>
            {exportError && <button type="button" className="link-btn" onClick={() => preparePdf()}>Thử tạo lại</button>}
          </div>
        )}
        <PayslipDocument ref={ref} data={data} />
      </div>
    </div>
  );
}

async function createPayslipPdfBlob(element) {
  const canvas = await html2canvas(element, { scale: 2.2, backgroundColor: '#ffffff', useCORS: true, logging: false });
  if (!canvas.width || !canvas.height) throw new Error('Phiếu lương không có nội dung để xuất.');
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = 210, pageH = 297, margin = 8;
  const ratio = Math.min((pageW - margin * 2) / canvas.width, (pageH - margin * 2) / canvas.height);
  const width = canvas.width * ratio, height = canvas.height * ratio;
  pdf.addImage(canvas.toDataURL('image/jpeg', 0.96), 'JPEG', (pageW - width) / 2, (pageH - height) / 2, width, height);
  return pdf.output('blob');
}

function payslipFilename(data) {
  const employee = data.employee || {}, period = data.period || {};
  const safePart = value => String(value || '').trim().replace(/\s+/g, '_').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/[. ]+$/, '');
  const employeeName = safePart(employee.full_name) || 'nhan_vien';
  const employeeCode = safePart(employee.employee_code);
  return `Phieu_luong_${employeeName}${employeeCode ? `_${employeeCode}` : ''}_${String(period.salary_month || '').padStart(2, '0')}-${period.salary_year || ''}.pdf`;
}

const PayslipDocument = forwardRef(function PayslipDocument({ data }, ref) {
  const e = data.employee || {}, i = data.item || {}, p = data.period || {}, c = data.company || {};
  const totalDeduction = i.total_deduction ?? DEDUCTION_FIELDS.reduce((sum, field) => sum + (Number(i[field]) || 0), 0);
  const exemptOtPay = Math.max(0, Number(i.exempt_ot_pay) || 0);
  const advanceDeduction = Math.max(0, Number(i.advance_deduction) || 0);
  const rawNet = (Number(i.gross_salary) || 0) - (Number(totalDeduction) || 0);
  const displayNet = Math.max(0, Number(i.net_salary ?? rawNet) || 0);

  const extraLeft = [];
  if (exemptOtPay > 0) extraLeft.push({ label: 'OT miễn thuế TNCN', value: exemptOtPay });

  const extraRight = [];
  if (advanceDeduction > 0) extraRight.push({ label: 'Tạm ứng', value: advanceDeduction });

  const extraRowCount = Math.max(extraLeft.length, extraRight.length);

  return (
    <div className="payslip-document" ref={ref}>
      <div className="payslip-company">
        <img src="/assets/images/logo-th79.png" alt={c.company_name || 'T&H 79'} />
        <div>
          <strong>{c.company_name || 'CÔNG TY TNHH ĐẦU TƯ T&H 79'}</strong>
          <span>Địa chỉ: {c.address || '33 Đường A8, P. Bình Tân, TP.HCM'}</span>
          <span>Email: {c.email || 'congtytnhdaututh79@gmail.com'} | Website: {c.website || 'daututh79.com'}</span>
        </div>
        <div>
          <span>MST: {c.tax_code || '0319573421'}</span>
          <span>{c.phone ? `Hotline: ${c.phone}` : ''}</span>
        </div>
      </div>
      <h1>PHIẾU LƯƠNG THÁNG {String(p.salary_month || '').padStart(2, '0')}/{p.salary_year || ''}</h1>
      <table className="payslip-info">
        <tbody>
          <tr><td><b>Họ Tên NV:</b> {e.full_name || '—'}</td><td><b>Mã NV:</b> {e.employee_code || e.id || '—'}</td></tr>
          <tr><td><b>Chức Danh:</b> {e.position_name || '—'}</td><td><b>STK:</b> {e.bank_account_number || '—'} {e.bank_name ? `(${e.bank_name})` : ''}</td></tr>
          <tr><td><b>Nhận Việc:</b> {fmtDate(e.join_date)}</td><td><b>Ngày công chuẩn:</b> {i.standard_work_days || 0}</td></tr>
          <tr><td><b>Công thực tế:</b> {i.actual_work_days || 0}</td><td><b>Các khoản khấu trừ:</b></td></tr>
          <tr><td><b>Lương áp dụng:</b> {money(i.applied_salary)}</td><td><b>BHXH</b><span>{money(i.social_insurance_employee)}</span></td></tr>
          <tr><td><b>Lương theo công:</b> {money(i.salary_by_work_days)}</td><td><b>BHYT</b><span>{money(i.health_insurance_employee)}</span></td></tr>
          <tr><td><b>Phụ cấp:</b> {money(i.allowance_total)}</td><td><b>BHTN</b><span>{money(i.unemployment_insurance_employee)}</span></td></tr>
          <tr><td><b>Lương ngoài giờ:</b> {money(i.overtime_pay)}</td><td><b>Thuế TNCN</b><span>{money(i.personal_income_tax)}</span></td></tr>
          <tr><td><b>Thưởng / thu nhập khác:</b> {money((Number(i.bonus) || 0) + (Number(i.other_income) || 0))}</td><td><b>Khấu trừ khác</b><span>{money(i.other_deduction)}</span></td></tr>
          {Array.from({ length: extraRowCount }, (_, idx) => {
            const left = extraLeft[idx];
            const right = extraRight[idx];
            return (
              <tr key={`extra-${idx}`}>
                <td>{left ? <><b>{left.label}:</b> <span>{money(left.value)}</span></> : null}</td>
                <td>{right ? <><b>{right.label}</b><span>{money(right.value)}</span></> : null}</td>
              </tr>
            );
          })}
          <tr><td><b>Gross:</b><span>{money(i.gross_salary)}</span></td><td><b>Tổng khấu trừ:</b><span>{money(totalDeduction)}</span></td></tr>
          <tr className="payslip-net"><td colSpan="2"><b>Thực lĩnh</b><strong>{money(displayNet)}</strong></td></tr>
        </tbody>
      </table>
      {Array.isArray(i.adjustment_logs) && i.adjustment_logs.length > 0 && (
        <div style={{ marginTop: 12, padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 6, background: '#f8fafc', fontSize: 11.5 }}>
          <strong style={{ display: 'block', marginBottom: 4 }}>Chi tiết lý do điều chỉnh kế toán</strong>
          <ul style={{ margin: 0, paddingLeft: 16, display: 'grid', gap: 3 }}>
            {i.adjustment_logs.slice(-8).reverse().map((adj, idx) => (
              <li key={`${adj.field}-${adj.at || idx}`}>
                <b>{adj.label || ADJUSTMENT_FIELD_LABELS[adj.field] || adj.field}:</b>{' '}
                {formatAdjustmentValue(adj.field, adj.old_value)} → {formatAdjustmentValue(adj.field, adj.new_value)} —{' '}
                <span>{adj.reason}</span>
                {adj.actor ? <span style={{ color: '#64748b' }}> ({adj.actor}{adj.at ? ` · ${fmtDate(adj.at)}` : ''})</span> : null}
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="payslip-foot">
        <span>Phiếu lương được xuất từ hệ thống HRM T&amp;H 79.</span>
        <span>Ngày xuất: {fmtDate(new Date())}</span>
      </div>
    </div>
  );
});
