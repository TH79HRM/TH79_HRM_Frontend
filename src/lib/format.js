const DATE_FMT = new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
const MONEY_FMT = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });

export const fmtDate = v => {
  if (!v) return '—';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? '—' : DATE_FMT.format(d);
};
export const money = v => MONEY_FMT.format(Number(v || 0));
export const initials=name=>String(name||'?').trim().split(/\s+/).slice(-2).map(x=>Array.from(x)[0]||'').join('').toUpperCase();
const STATUS_LABELS={
  active:'Chính thức',
  probation:'Thử việc',
  on_leave:'Nghỉ phép',
  resigned:'Đã nghỉ',
  terminated:'Chấm dứt',
  inactive:'Ngưng hoạt động',
  todo:'Chưa làm',
  done:'Hoàn tất',
  completed:'Hoàn tất',
  blocked:'Bị chặn',
  in_progress:'Đang thực hiện',
  ongoing:'Đang diễn ra',
  planned:'Kế hoạch',
  pending:'Chờ duyệt',
  approved:'Đã duyệt',
  rejected:'Từ chối',
  cancelled:'Đã hủy',
  canceled:'Đã hủy',
  expired:'Hết hạn',
  paused:'Tạm dừng',
  locked:'Đã khóa',
  disabled:'Đã tắt',
  draft:'Nháp',
  attendance_locked:'Đã chốt công',
  calculated:'Đã tính lương',
  open:'Đang mở',
  closed:'Đã đóng',
  paid:'Đã chi trả',
  confirmed:'Đã xác nhận',
  processing:'Đang xử lý',
  overdue:'Quá hạn',
  expiring:'Sắp hết hạn',
  present:'Đúng giờ',
  late:'Đi muộn',
  absent:'Vắng mặt',
  leave:'Nghỉ phép',
  holiday:'Ngày lễ',
  half_day:'Nửa ngày'
};

export const statusLabel=s=>{
  const raw=String(s??'').trim();
  if(!raw)return '—';
  return STATUS_LABELS[raw]||STATUS_LABELS[raw.toLowerCase()]||raw;
};

// MongoDB migrations may temporarily miss the old numeric MySQL `id`.
// Never build React keys/routes directly from a possibly undefined field.
export const entityId=(row)=>{
  const value=row?.id ?? row?._id;
  if(value===null||value===undefined||value===''||value==='undefined'||value==='null')return null;
  if(typeof value==='object'&&value?.$oid)return String(value.$oid);
  return String(value);
};

export const employeeRouteId=(row)=>{
  const oid=row?._id;
  const oidStr=typeof oid==='object'&&oid?.$oid?String(oid.$oid):oid!==null&&oid!==undefined?String(oid):'';
  if(/^[a-f0-9]{24}$/i.test(oidStr))return oidStr;
  return entityId(row);
};
export const entityKey=(row,fallback='row')=>entityId(row) ?? row?.employee_code ?? row?.branch_code ?? row?.department_code ?? row?.position_code ?? row?.document_code ?? row?.role_code ?? row?.permission_code ?? `${fallback}-${JSON.stringify(row||{})}`;

export function foldVietnamese(value){
  return String(value??'')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g,'')
    .replace(/đ/g,'d')
    .replace(/Đ/g,'D')
    .toLowerCase()
    .trim();
}

export const DEFAULT_STANDARD_WORK_DAYS = 26;

export function computeCalendarStandardWorkDays(month, year) {
  const m = Number(month);
  const y = Number(year);
  if (!Number.isInteger(m) || m < 1 || m > 12 || !Number.isInteger(y) || y < 2000 || y > 2200) {
    return DEFAULT_STANDARD_WORK_DAYS;
  }
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  let total = 0;
  for (let d = 1; d <= days; d++) {
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    if (dow >= 1 && dow <= 5) total += 1;
    else if (dow === 6) total += 0.5;
  }
  return total;
}

export function resolveAccountTypeLabel(user={},roles=[]){
  if(Number(user?.is_super_admin)===1||user?.is_super_admin===true||user?.isSuperAdmin)return 'Super Admin';
  const roleList=Array.isArray(roles)&&roles.length?roles:(Array.isArray(user?.roles)?user.roles:[]);
  const isAdminRole=roleList.some(r=>/admin|quản trị|system/i.test(`${r?.role_code||''} ${r?.role_name||''}`));
  return isAdminRole?'Admin':'Nhân viên';
}
