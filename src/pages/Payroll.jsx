import {Fragment,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {Link} from 'react-router-dom';
import {
  AlertTriangle,ArrowDown,ArrowUp,ArrowUpDown,Banknote,Bookmark,Building2,Calculator,
  CalendarDays,Check,CheckCircle2,ChevronDown,ChevronLeft,ChevronRight,Columns3,Download,
  Eye,FileCheck2,FileSpreadsheet,History,Info,Layers,Lock,MessageSquareWarning,MoreHorizontal,Paperclip,Plus,
  RefreshCw,RotateCcw,Save,Search,Settings2,ShieldCheck,Trash2,TriangleAlert,Unlock,
  UsersRound,WalletCards,X
} from 'lucide-react';
import {api,apiUrl} from '../lib/api';
import PeriodBoardStatus from '../components/PeriodBoardStatus';
import {Loading,PageHeader,Modal,Empty,Toast} from '../components/ui';
import PayslipModal from '../components/PayslipModal';
import MoneyInput from '../components/MoneyInput';
import {computeCalendarStandardWorkDays,DEFAULT_STANDARD_WORK_DAYS,employeeRouteId,fmtDate,foldVietnamese,initials,money} from '../lib/format';
import {
  ADJUSTMENT_FIELD_LABELS,
  MIN_ADJUSTMENT_REASON_LENGTH,
  detectModifiedAdjustmentFields,
  formatAdjustmentValue,
  readProofFileAsDataUrl,
  summarizeAdjustmentLogs
} from '../lib/payrollAdjustments';
import {useAuth} from '../hooks/useAuth';
import {isValidNumber} from '../lib/validation';

const REGION_OPTIONS=[
  {value:1,label:'Vùng I — 5.310.000 ₫/tháng',minWage:5310000},
  {value:2,label:'Vùng II — 4.730.000 ₫/tháng',minWage:4730000},
  {value:3,label:'Vùng III — 4.140.000 ₫/tháng',minWage:4140000},
  {value:4,label:'Vùng IV — 3.700.000 ₫/tháng',minWage:3700000}
];

const OT_EXEMPT_MODES=[
  {value:'full_2026',label:'Miễn 100% OT/đêm theo Luật 109/2025'},
  {value:'differential_legacy',label:'Chỉ miễn phần chênh lệch (quy định cũ)'},
  {value:'none',label:'Không miễn thuế tiền làm thêm giờ'}
];

const PERIOD_STATUS_META={
  draft:{label:'Nháp · Chưa chốt công',tone:'warning'},
  attendance_locked:{label:'Đã chốt công',tone:'neutral'},
  calculated:{label:'Đã tính lương',tone:'neutral'},
  approved:{label:'Đã duyệt',tone:'success'},
  paid:{label:'Đã chi trả',tone:'success'},
  closed:{label:'Đã khóa',tone:'danger'}
};

const SI_EXEMPT_LABELS={
  no_work:'Không phát sinh công',
  probation:'Thử việc',
  external_si:'Đóng BH nơi khác / chưa đóng',
  zero_base:'Mức đóng BH = 0 ₫',
  unpaid_14_days:'Nghỉ ≥ 14 ngày không lương (K5 Đ33)'
};

const FEEDBACK_META={
  confirmed:{label:'Đã xác nhận',tone:'success'},
  disputed:{label:'Đang khiếu nại',tone:'danger'},
  resolved:{label:'Đã xử lý',tone:'info'}
};

const LOCKED_STATUSES=['approved','paid','closed'];
const UNLOCKABLE_STATUSES=['attendance_locked','calculated','approved','paid','closed'];
const SAVED_VIEWS_KEY='th79_payroll_views_v1';

const DEFAULT_OPTIONAL_COLS={
  allowances:false,
  overtime:false,
  advance:false,
  employer_si:false,
  feedback:false
};

const OPTIONAL_COL_OPTIONS=[
  {key:'allowances',label:'Phụ cấp kỳ này'},
  {key:'overtime',label:'Tăng ca (OT)'},
  {key:'advance',label:'Tạm ứng'},
  {key:'employer_si',label:'BH doanh nghiệp đóng'},
  {key:'feedback',label:'Phản hồi nhân viên'}
];

const LEGAL_DEFAULTS_2026={
  effective_year:2026,
  effective_from:'2026-01-01',
  version:'LEGAL-2026-v1',
  standard_work_days:DEFAULT_STANDARD_WORK_DAYS,
  region:1,
  si_floor:5310000,
  si_bhxh_bhyt_cap:46800000,
  si_bhtn_cap:106200000,
  bhxh_employee_rate:8,
  bhyt_employee_rate:1.5,
  bhtn_employee_rate:1,
  personal_deduction:15500000,
  dependent_deduction:6200000,
  prorate_allowances:true,
  ot_tax_exempt_mode:'full_2026',
  probation_pit_rate:10,
  probation_pit_threshold:2000000,
  pit_brackets:[
    {up_to:10000000,rate:5},
    {up_to:30000000,rate:10},
    {up_to:60000000,rate:20},
    {up_to:100000000,rate:30},
    {up_to:null,rate:35}
  ]
};

const STATUTORY_DEDUCTION_FIELDS=[
  'social_insurance_employee',
  'health_insurance_employee',
  'unemployment_insurance_employee',
  'personal_income_tax'
];

const DEDUCTION_FIELDS=[
  ...STATUTORY_DEDUCTION_FIELDS,
  'other_deduction'
];

const ALL_DEDUCTION_FIELDS=[
  ...STATUTORY_DEDUCTION_FIELDS,
  'advance_deduction',
  'other_deduction'
];

const DEDUCTION_LABELS={
  social_insurance_employee:'BHXH',
  health_insurance_employee:'BHYT',
  unemployment_insurance_employee:'BHTN',
  personal_income_tax:'Thuế TNCN',
  advance_deduction:'Tạm ứng',
  other_deduction:'Khấu trừ khác'
};

const AUDIT_ACTION_LABELS={
  create:'Tạo kỳ lương',
  update_item:'Chỉnh sửa dòng lương',
  undo_item:'Hoàn tác dòng lương',
  sync_employees:'Đồng bộ nhân sự',
  sync_attendance:'Đồng bộ công & OT',
  recalculate:'Tính lại theo quy định',
  lock_attendance:'Chốt công kỳ lương',
  transition:'Chuyển trạng thái kỳ',
  unlock:'Mở khóa kỳ lương',
  update_settings:'Cập nhật mặc định pháp lý',
  resolve_dispute:'Xử lý khiếu nại phiếu lương',
  delete:'Xóa kỳ lương'
};

const AUDIT_DATE_TIME_FMT=new Intl.DateTimeFormat('vi-VN',{
  day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'
});

function fmtDateTime(value){
  if(!value)return '—';
  const d=new Date(value);
  return Number.isNaN(d.getTime())?'—':AUDIT_DATE_TIME_FMT.format(d);
}

function PeriodStatusBadge({status}){
  const meta=PERIOD_STATUS_META[status]||{label:status||'Nháp',tone:'neutral'};
  return <span className={`badge ${meta.tone}`}>{meta.label}</span>;
}

function itemKey(item){
  return String(item?.manage_id||item?.id||item?._id||item?.employee_id||'');
}

function getDepartmentName(item){
  const dept=String(item?.employee?.department_name||item?.department_name||'').trim();
  return dept||'Chưa phân phòng ban';
}

function resolveEmployeeName(item){
  return String(item?.employee?.full_name||item?.employee_name||'').trim();
}

function resolveEmployeeCode(item){
  return String(item?.employee?.employee_code||item?.employee_code||'').trim();
}

function resolveEmployeeProfilePath(item){
  const rid=item?.employee_route_id||employeeRouteId(item?.employee)||item?.employee_id;
  return rid?`/employees/${encodeURIComponent(rid)}`:'/employees';
}

function getMissingFieldsForItem(item){
  const reasons=[];
  if(!resolveEmployeeName(item))reasons.push('Chưa có tên');
  if((Number(item?.applied_salary)||0)<=0)reasons.push('Chưa có lương cơ bản');
  if((Number(item?.actual_work_days)||0)<=0)reasons.push('Chưa có công');
  return reasons;
}

function getEmploymentStatus(item){
  return String(item?.employee?.employment_status||item?.employment_status||'active').toLowerCase();
}

function getEmployerInsuranceTotal(item){
  if(item?.employer_insurance_total!==undefined&&item?.employer_insurance_total!==null){
    return Number(item.employer_insurance_total)||0;
  }
  return (Number(item?.employer_social_insurance)||0)+(Number(item?.employer_health_insurance)||0)+(Number(item?.employer_unemployment_insurance)||0);
}

function getEffectiveAllowance(item){
  if(item?.effective_allowance!==undefined&&item?.effective_allowance!==null){
    return Number(item.effective_allowance)||0;
  }
  return (Number(item?.actual_work_days)||0)<=0?0:(Number(item?.allowance_total)||0);
}

function readSavedViews(){
  try{
    const parsed=JSON.parse(localStorage.getItem(SAVED_VIEWS_KEY)||'[]');
    return Array.isArray(parsed)?parsed:[];
  }catch{
    return [];
  }
}

function computeMomDelta(currentVal,prevVal,prevPeriod,isCount=false){
  if(!prevPeriod)return {text:'Chưa có kỳ trước',dir:'neutral'};
  const prevLabel=`${String(prevPeriod.salary_month||'').padStart(2,'0')}/${prevPeriod.salary_year||''}`;
  const cur=Number(currentVal)||0;
  const prev=Number(prevVal)||0;
  if(isCount){
    const diff=cur-prev;
    if(diff===0)return {text:`Không đổi so với ${prevLabel}`,dir:'neutral'};
    return {
      text:`${diff>0?'+':''}${diff} NV so với ${prevLabel}`,
      dir:diff>0?'up':'down'
    };
  }
  if(prev<=0){
    if(cur<=0)return {text:`0,0% so với ${prevLabel}`,dir:'neutral'};
    return {text:`Mới phát sinh (kỳ ${prevLabel}: 0 ₫)`,dir:'up'};
  }
  const pct=((cur-prev)/prev)*100;
  const formatted=Math.abs(pct).toFixed(1).replace('.',',');
  if(Math.abs(pct)<0.05)return {text:`0,0% so với ${prevLabel}`,dir:'neutral'};
  return {
    text:`${pct>0?'+':'-'}${formatted}% so với ${prevLabel}`,
    dir:pct>0?'up':'down'
  };
}

function exportPayrollCsv(rows,filename){
  const headers=[
    'STT','Mã NV','Họ và tên','Phòng ban','Chức vụ','Trạng thái',
    'Lương áp dụng','Ngày công','Công chuẩn','Phụ cấp','Giờ OT','Tiền OT',
    'Thưởng','Thu nhập khác','Tổng Gross','BHXH NLĐ','BHYT NLĐ','BHTN NLĐ',
    'Thuế TNCN','Tạm ứng','Khấu trừ khác','Tổng khấu trừ',
    'Thực lãnh','BH DN đóng','Phản hồi NV','Lý do điều chỉnh','Ghi chú'
  ];
  const esc=v=>`"${String(v??'').replace(/"/g,'""')}"`;
  const lines=[
    headers.map(esc).join(','),
    ...rows.map((item,idx)=>{
      const e=item.employee||{};
      const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
      const displayNet=Math.max(0,Number(item.net_salary??rawNet)||0);
      const fb=FEEDBACK_META[item.payslip_feedback_status]?.label||'Chưa phản hồi';
      return [
        idx+1,
        resolveEmployeeCode(item)||`NV-${item.employee_id}`,
        resolveEmployeeName(item)||`Chưa có tên (#${item.employee_id})`,
        getDepartmentName(item),
        e.position_name||item.position_name||'',
        getEmploymentStatus(item)==='probation'?'Thử việc':'Chính thức',
        Number(item.applied_salary)||0,
        Number(item.actual_work_days)||0,
        Number(item.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS,
        getEffectiveAllowance(item),
        Number(item.overtime_hours)||0,
        Number(item.overtime_pay)||0,
        Number(item.bonus)||0,
        Number(item.other_income)||0,
        Number(item.gross_salary)||0,
        Number(item.social_insurance_employee)||0,
        Number(item.health_insurance_employee)||0,
        Number(item.unemployment_insurance_employee)||0,
        Number(item.personal_income_tax)||0,
        Number(item.advance_deduction)||0,
        Number(item.other_deduction)||0,
        Number(item.total_deduction)||0,
        displayNet,
        getEmployerInsuranceTotal(item),
        fb,
        summarizeAdjustmentLogs(item),
        item.note||''
      ].map(esc).join(',');
    })
  ];
  const blob=new Blob([`\uFEFF${lines.join('\r\n')}`],{type:'text/csv;charset=utf-8;'});
  const url=URL.createObjectURL(blob);
  const a=document.createElement('a');
  a.href=url;
  a.download=filename;
  a.click();
  URL.revokeObjectURL(url);
}

export default function Payroll(){
  const {has,user}=useAuth();
  const canViewSensitive=has('employee.sensitive.view');
  const canManage=has('payroll.manage');
  const canEditSettings=Boolean(user?.isSuperAdmin);
  const [summary,setSummary]=useState(null);
  const [globalSettings,setGlobalSettings]=useState(null);
  const [activeId,setActiveId]=useState('');
  const [detail,setDetail]=useState(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState('');
  const [openPeriod,setOpenPeriod]=useState(false);
  const [openSettings,setOpenSettings]=useState(false);
  const [openUnlock,setOpenUnlock]=useState(false);
  const [openAudit,setOpenAudit]=useState(false);
  const [auditState,setAuditState]=useState({loading:false,error:'',items:[]});
  const [confirmDialog,setConfirmDialog]=useState(null);
  const [workDaysReasonModal,setWorkDaysReasonModal]=useState(null);
  const [payslip,setPayslip]=useState(null);
  const [drawerItemId,setDrawerItemId]=useState(null);
  const [busy,setBusy]=useState(false);
  const [toast,setToast]=useState(null);

  // Phase 7.1 Filters, Grouping, Sorting, Saved Views, Column Picker, Pagination, Selection
  const [query,setQuery]=useState('');
  const [deptFilter,setDeptFilter]=useState('');
  const [empStatusFilter,setEmpStatusFilter]=useState('all');
  const [modeFilter,setModeFilter]=useState('all');
  const [alertFilter,setAlertFilter]=useState('');
  const [groupByDept,setGroupByDept]=useState(false);
  const [collapsedDepts,setCollapsedDepts]=useState(()=>new Set());
  const [sortState,setSortState]=useState({key:'full_name',dir:'asc'});
  const [showCols,setShowCols]=useState(()=>({...DEFAULT_OPTIONAL_COLS}));
  const [pageSize,setPageSize]=useState(25);
  const [page,setPage]=useState(1);
  const [selectedIds,setSelectedIds]=useState(()=>new Set());

  // Popovers & Saved views
  const [savedViews,setSavedViews]=useState(()=>readSavedViews());
  const [activeViewId,setActiveViewId]=useState('');
  const [openSaveViewModal,setOpenSaveViewModal]=useState(false);
  const [newViewName,setNewViewName]=useState('');
  const [openSyncMenu,setOpenSyncMenu]=useState(false);
  const [openMoreMenu,setOpenMoreMenu]=useState(false);
  const [openCustomMenu,setOpenCustomMenu]=useState(false);
  const [openLegalPopover,setOpenLegalPopover]=useState(false);
  const [listScope,setListScope]=useState('ready');
  const [showIncompleteBox,setShowIncompleteBox]=useState(false);

  const syncMenuRef=useRef(null);
  const moreMenuRef=useRef(null);
  const customMenuRef=useRef(null);
  const legalPopoverRef=useRef(null);

  const notify=(message,tone='success')=>setToast({message,tone,key:Date.now()});
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),3800);return()=>clearTimeout(t)},[toast]);

  // Close popovers on outside click / Esc
  useEffect(()=>{
    if(!openSyncMenu&&!openMoreMenu&&!openCustomMenu&&!openLegalPopover)return;
    const onDocDown=e=>{
      if(openSyncMenu&&syncMenuRef.current&&!syncMenuRef.current.contains(e.target))setOpenSyncMenu(false);
      if(openMoreMenu&&moreMenuRef.current&&!moreMenuRef.current.contains(e.target))setOpenMoreMenu(false);
      if(openCustomMenu&&customMenuRef.current&&!customMenuRef.current.contains(e.target))setOpenCustomMenu(false);
      if(openLegalPopover&&legalPopoverRef.current&&!legalPopoverRef.current.contains(e.target))setOpenLegalPopover(false);
    };
    const onKey=e=>{
      if(e.key==='Escape'){setOpenSyncMenu(false);setOpenMoreMenu(false);setOpenCustomMenu(false);setOpenLegalPopover(false);}
    };
    document.addEventListener('mousedown',onDocDown);
    document.addEventListener('keydown',onKey);
    return()=>{document.removeEventListener('mousedown',onDocDown);document.removeEventListener('keydown',onKey);};
  },[openSyncMenu,openMoreMenu,openCustomMenu,openLegalPopover]);

  // Close slide-over drawer on Esc
  useEffect(()=>{
    if(!drawerItemId)return;
    const onKey=e=>{if(e.key==='Escape')setDrawerItemId(null);};
    document.addEventListener('keydown',onKey);
    return()=>document.removeEventListener('keydown',onKey);
  },[drawerItemId]);

  const loadSettings=async()=>{
    try{
      const s=await api('/payroll/settings');
      setGlobalSettings(s);
    }catch{}
  };

  const loadSummary=async(selectNewest=false)=>{
    const r=await api('/payroll');
    setSummary(r);
    if(selectNewest||!activeId){
      const first=(r.periods||[])[0];
      if(first)setActiveId(periodKey(first));
    }
  };

  useEffect(()=>{
    loadSummary(true).catch(e=>notify(e.message,'error'));
    loadSettings();
  },[]);

  useEffect(()=>{
    if(!activeId){setDetail(null);setDetailLoading(false);setDetailError('');return}
    let active=true;
    setDetail(null);
    setDetailLoading(true);
    setDetailError('');
    setSelectedIds(new Set());
    setDrawerItemId(null);
    setPage(1);
    api(`/payroll/periods/${encodeURIComponent(activeId)}`).then(r=>{
      if(!active)return;
      setDetail(r);
      if(r?.settings)setGlobalSettings(r.settings);
      setDetailLoading(false);
    }).catch(e=>{
      if(!active)return;
      setDetailLoading(false);
      setDetailError(e.message||'Không thể tải dữ liệu kỳ lương.');
      notify(e.message,'error');
    });
    return()=>{active=false};
  },[activeId]);

  const reloadDetail=async()=>{
    if(!activeId)return;
    setDetailError('');
    const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}`);
    setDetail(r);
    if(r?.settings)setGlobalSettings(r.settings);
    await loadSummary(false);
  };

  const periods=summary?.periods||[];
  const period=detail?.period;
  const items=detail?.items||[];
  const periodStatus=period?.status||'draft';
  const isDraft=periodStatus==='draft';
  const isLocked=LOCKED_STATUSES.includes(periodStatus);
  const canUnlock=UNLOCKABLE_STATUSES.includes(periodStatus);

  // Previous chronological period for MoM delta
  const previousPeriod=useMemo(()=>{
    if(!period||!periods.length)return null;
    const curOrd=(Number(period.salary_year)||0)*100+(Number(period.salary_month)||0);
    const earlier=periods
      .filter(p=>{
        const ord=(Number(p.salary_year)||0)*100+(Number(p.salary_month)||0);
        return periodKey(p)!==periodKey(period)&&ord>0&&ord<curOrd;
      })
      .sort((a,b)=>((Number(b.salary_year)||0)*100+(Number(b.salary_month)||0))-((Number(a.salary_year)||0)*100+(Number(a.salary_month)||0)));
    return earlier[0]||null;
  },[period,periods]);

  // Alert summary & ready/incomplete split
  const alertCounts=useMemo(()=>{
    let missingNameCount=0;
    let missingWorkCount=0;
    let missingSalaryCount=0;
    let manualCount=0;
    let warningCount=0;
    let disputeCount=0;
    let incompleteCount=0;
    for(const x of items){
      const missing=getMissingFieldsForItem(x);
      if(missing.length>0)incompleteCount++;
      if(!resolveEmployeeName(x))missingNameCount++;
      if((Number(x.actual_work_days)||0)<=0)missingWorkCount++;
      if((Number(x.applied_salary)||0)<=0)missingSalaryCount++;
      if(Boolean(x.manual_deductions)||manualDeductionFields(x).length>0)manualCount++;
      const deficit=(Number(x.negative_net_deficit)||0)>0||((Number(x.gross_salary)||0)-(Number(x.total_deduction)||0)<0);
      if(Boolean(x.below_si_floor)||deficit)warningCount++;
      if(x.payslip_feedback_status==='disputed')disputeCount++;
    }
    return {missingNameCount,missingWorkCount,missingSalaryCount,manualCount,warningCount,disputeCount,incompleteCount,readyCount:items.length-incompleteCount};
  },[items]);

  const incompleteItems=useMemo(()=>items.filter(x=>getMissingFieldsForItem(x).length>0),[items]);

  const effectiveReadyOnly=Boolean(
    listScope==='ready'
    &&!query.trim()
    &&!deptFilter
    &&empStatusFilter==='all'
    &&modeFilter==='all'
    &&!alertFilter
    &&alertCounts.readyCount>0
    &&alertCounts.incompleteCount>0
  );

  // Unique departments for filter dropdown
  const departmentOptions=useMemo(()=>{
    const set=new Set();
    for(const item of items)set.add(getDepartmentName(item));
    return [...set].sort((a,b)=>a.localeCompare(b,'vi'));
  },[items]);

  // Filtered items
  const filteredItems=useMemo(()=>{
    const q=foldVietnamese(query);
    return items.filter(item=>{
      if(effectiveReadyOnly&&getMissingFieldsForItem(item).length>0)return false;
      const e=item.employee||{};
      const empName=resolveEmployeeName(item);
      const empCode=resolveEmployeeCode(item);
      const isManual=Boolean(item.manual_deductions)||manualDeductionFields(item).length>0;
      if(modeFilter==='manual'&&!isManual)return false;
      if(modeFilter==='auto'&&isManual)return false;
      if(deptFilter&&getDepartmentName(item)!==deptFilter)return false;
      if(empStatusFilter!=='all'){
        const st=getEmploymentStatus(item);
        if(empStatusFilter==='probation'&&st!=='probation')return false;
        if(empStatusFilter==='active'&&st==='probation')return false;
      }
      if(alertFilter==='incomplete'&&getMissingFieldsForItem(item).length===0)return false;
      if(alertFilter==='missing_name'&&empName)return false;
      if(alertFilter==='missing_work'&&(Number(item.actual_work_days)||0)>0)return false;
      if(alertFilter==='missing_salary'&&(Number(item.applied_salary)||0)>0)return false;
      if(alertFilter==='manual'&&!isManual)return false;
      if(alertFilter==='warning'){
        const hasWarn=Boolean(item.below_si_floor)||(Number(item.negative_net_deficit)||0)>0||((Number(item.gross_salary)||0)-(Number(item.total_deduction)||0)<0);
        if(!hasWarn)return false;
      }
      if(alertFilter==='disputed'&&item.payslip_feedback_status!=='disputed')return false;
      if(!q)return true;
      const hay=foldVietnamese(`${empName} ${empCode} ${e.position_name||item.position_name||''} ${e.department_name||item.department_name||''} ${e.branch_name||item.branch_name||''}`);
      return hay.includes(q);
    });
  },[items,query,deptFilter,empStatusFilter,modeFilter,alertFilter,effectiveReadyOnly]);

  // Sorted items
  const sortedItems=useMemo(()=>{
    const list=[...filteredItems];
    const mul=sortState.dir==='desc'?-1:1;
    list.sort((a,b)=>{
      if(groupByDept){
        const da=getDepartmentName(a);
        const db=getDepartmentName(b);
        const cmpDept=da.localeCompare(db,'vi');
        if(cmpDept!==0)return cmpDept;
      }
      if(sortState.key==='full_name'){
        const na=resolveEmployeeName(a)||`NV #${a.employee_id}`;
        const nb=resolveEmployeeName(b)||`NV #${b.employee_id}`;
        return na.localeCompare(nb,'vi')*mul;
      }
      const va=sortState.key==='net_salary'
        ?Math.max(0,Number(a.net_salary??((Number(a.gross_salary)||0)-(Number(a.total_deduction)||0)))||0)
        :(Number(a[sortState.key])||0);
      const vb=sortState.key==='net_salary'
        ?Math.max(0,Number(b.net_salary??((Number(b.gross_salary)||0)-(Number(b.total_deduction)||0)))||0)
        :(Number(b[sortState.key])||0);
      if(va!==vb)return (va-vb)*mul;
      return resolveEmployeeName(a).localeCompare(resolveEmployeeName(b),'vi');
    });
    return list;
  },[filteredItems,sortState,groupByDept]);

  // Department subtotals (computed across all filtered items)
  const deptSubtotals=useMemo(()=>{
    const map=new Map();
    for(const item of sortedItems){
      const dept=getDepartmentName(item);
      const cur=map.get(dept)||{count:0,gross:0,net:0};
      const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
      cur.count+=1;
      cur.gross+=Number(item.gross_salary)||0;
      cur.net+=Math.max(0,Number(item.net_salary??rawNet)||0);
      map.set(dept,cur);
    }
    return map;
  },[sortedItems]);

  // Pagination
  const totalPages=Math.max(1,Math.ceil(sortedItems.length/pageSize));
  const safePage=Math.min(page,totalPages);
  useEffect(()=>{if(page>totalPages)setPage(totalPages)},[page,totalPages]);
  const pageStart=(safePage-1)*pageSize;
  const pageItems=useMemo(()=>sortedItems.slice(pageStart,pageStart+pageSize),[sortedItems,pageStart,pageSize]);

  // Group current page items by department when groupByDept is enabled
  const groupedPageSections=useMemo(()=>{
    if(!groupByDept)return null;
    const groups=[];
    const idxMap=new Map();
    for(const item of pageItems){
      const dept=getDepartmentName(item);
      if(!idxMap.has(dept)){
        idxMap.set(dept,groups.length);
        groups.push({dept,rows:[]});
      }
      groups[idxMap.get(dept)].rows.push(item);
    }
    return groups;
  },[groupByDept,pageItems]);

  const activeDrawerItem=useMemo(
    ()=>drawerItemId?items.find(x=>itemKey(x)===drawerItemId)||null:null,
    [drawerItemId,items]
  );

  const reconciliation=useMemo(()=>{
    const totalGross=Number(period?.total_gross??items.reduce((s,x)=>s+(Number(x.gross_salary)||0),0))||0;
    const totalDeduction=Number(period?.total_deduction??items.reduce((s,x)=>s+(Number(x.total_deduction)||0),0))||0;
    const totalNet=Number(period?.total_net??items.reduce((s,x)=>s+Math.max(0,Number(x.net_salary)||0),0))||0;
    const rawNetSum=totalGross-totalDeduction;
    const clampedCount=items.filter(x=>(Number(x.gross_salary)||0)-(Number(x.total_deduction)||0)<0).length;
    const diff=Math.round(totalNet-rawNetSum);
    return {totalGross,totalDeduction,totalNet,rawNetSum,clampedCount,diff,hasGap:items.length>0&&(clampedCount>0||Math.abs(diff)>0)};
  },[period,items]);

  const saveItem=async(item,patch)=>{
    if(isLocked){notify('Kỳ lương đang khóa, vui lòng mở khóa trước khi chỉnh sửa.','error');return false}
    const id=item.manage_id||item.id;
    if(!id)return notify('Dòng lương chưa có định danh hợp lệ.','error');
    try{
      const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify(patch)});
      const changedStatutory=STATUTORY_DEDUCTION_FIELDS.filter(field=>Object.prototype.hasOwnProperty.call(patch,field)&&Number(patch[field]||0)!==Number(item[field]||0));
      const hasServerFieldMetadata=['manual_deduction_fields','manually_edited_fields','manual_fields'].some(field=>Array.isArray(r.item?.[field])||(r.item?.[field]&&typeof r.item[field]==='object'));
      const manualFields=hasServerFieldMetadata?manualDeductionFields(r.item):[...new Set([...manualDeductionFields(item),...changedStatutory])];
      const savedItem=patch.force_auto
        ?{...r.item,manual_deductions:false,manual_deduction_fields:[],manually_edited_fields:[],manual_fields:[]}
        :changedStatutory.length||manualFields.length
          ?{...r.item,manual_deductions:Boolean(r.item?.manual_deductions||manualFields.length),manual_deduction_fields:manualFields}
          :r.item;
      setDetail(d=>{
        const nextItems=(d?.items||[]).map(x=>(x.manage_id||x.id)===(item.manage_id||item.id)?{...x,...savedItem,employee:x.employee}:x);
        const totals=nextItems.reduce((a,x)=>{a.gross+=Number(x.gross_salary)||0;a.deduction+=Number(x.total_deduction)||0;a.net+=Math.max(0,Number(x.net_salary)||0);return a},{gross:0,deduction:0,net:0});
        return {...d,items:nextItems,period:{...d.period,total_employee:nextItems.length,total_gross:totals.gross,total_deduction:totals.deduction,total_net:totals.net}};
      });
      loadSummary(false).catch(()=>{});
      return true;
    }catch(e){notify(e.message,'error');reloadDetail().catch(()=>{});return false}
  };

  const localPatch=(item,patch)=>setDetail(d=>({...d,items:(d.items||[]).map(x=>(x.manage_id||x.id)===(item.manage_id||item.id)?{...x,...patch}:x)}));

  const runAction=async(fn,fallbackMsg)=>{
    setBusy(true);
    try{
      const r=await fn();
      notify(r?.message||fallbackMsg||'Thao tác thành công.');
      await reloadDetail();
    }catch(e){
      notify(e.message||'Thao tác thất bại.','error');
    }finally{
      setBusy(false);
    }
  };

  const syncEmployees=()=>runAction(
    ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/sync-employees`,{method:'POST'}),
    'Đã đồng bộ nhân sự.'
  );

  const syncAttendance=()=>setConfirmDialog({
    title:'Xác nhận đồng bộ công & OT',
    message:`Đồng bộ dữ liệu từ Chấm công cho ${formatPeriodName(period)}? Thao tác này sẽ ghi đè ngày công thực tế (actual_work_days) và số giờ / tiền OT của các nhân sự theo bảng công tháng.`,
    confirmLabel:'Đồng bộ công & OT',
    tone:'primary',
    onConfirm:()=>runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/sync-attendance`,{method:'POST'}),
      'Đã đồng bộ công & OT.'
    )
  });

  const recalculate=()=>setConfirmDialog({
    title:'Xác nhận tính lại theo quy định',
    message:'Tính lại toàn bộ bảng lương theo cấu hình pháp lý của kỳ? Thao tác này sẽ đặt lại (reset) toàn bộ khoản BHXH/BHYT/BHTN và Thuế TNCN đang chỉnh tay về chế độ tính tự động.',
    confirmLabel:'Tính lại toàn bộ',
    tone:'danger',
    onConfirm:()=>runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/recalculate`,{method:'POST'}),
      'Đã tính lại toàn bộ bảng lương.'
    )
  });

  const lockAttendance=()=>setConfirmDialog({
    title:'Xác nhận chốt công kỳ lương',
    message:`Chốt công cho ${formatPeriodName(period)}? Bảng chấm công tháng ${String(period?.salary_month||'').padStart(2,'0')}/${period?.salary_year||''} sẽ bị khóa (không thể sửa công hay duyệt giải trình công mới) cho đến khi mở khóa kỳ lương.`,
    confirmLabel:'Chốt công',
    tone:'primary',
    onConfirm:()=>runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/lock-attendance`,{method:'POST'}),
      'Đã chốt công kỳ lương.'
    )
  });

  const transitionStatus=(nextStatus)=>{
    const exec=()=>runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/transition`,{method:'POST',body:JSON.stringify({status:nextStatus})}),
      'Đã cập nhật trạng thái kỳ lương.'
    );
    if(nextStatus==='approved'){
      setConfirmDialog({
        title:'Xác nhận duyệt bảng lương',
        message:`Duyệt bảng lương ${formatPeriodName(period)}? Sau khi duyệt, phiếu lương sẽ hiển thị trên cổng cá nhân của nhân viên và mọi thao tác chỉnh sửa bảng lương sẽ bị khóa.`,
        confirmLabel:'Duyệt bảng lương',
        tone:'primary',
        onConfirm:exec
      });
      return;
    }
    exec();
  };

  const undoItem=item=>{
    if(isLocked)return;
    const id=item.manage_id||item.id;
    if(!id)return;
    runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}/undo`,{method:'POST'}),
      `Đã hoàn tác thay đổi gần nhất của ${item.employee?.full_name||'nhân viên'}.`
    );
  };

  const resolveDispute=async(item,note='')=>{
    const id=item.manage_id||item.id;
    if(!id)return;
    await runAction(
      ()=>api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}/resolve-dispute`,{method:'POST',body:JSON.stringify({note})}),
      `Đã đánh dấu xử lý khiếu nại của ${item.employee?.full_name||'nhân viên'}.`
    );
  };

  const bulkRecalculateSelected=()=>{
    const targets=items.filter(x=>selectedIds.has(itemKey(x)));
    if(!targets.length||isLocked)return;
    setConfirmDialog({
      title:`Tính lại ${targets.length} nhân sự đã chọn`,
      message:`Hệ thống sẽ đặt lại BHXH/BHYT/BHTN và Thuế TNCN của ${targets.length} nhân sự đã chọn về chế độ tính tự động theo cấu hình pháp lý kỳ hiện tại.`,
      confirmLabel:`Tính lại (${targets.length})`,
      tone:'primary',
      onConfirm:async()=>{
        setBusy(true);
        let okCount=0;
        let failCount=0;
        try{
          for(const target of targets){
            const id=target.manage_id||target.id;
            if(!id){failCount++;continue;}
            try{
              await api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}`,{
                method:'PUT',
                body:JSON.stringify({force_auto:true,manual_deductions:false,reason:'Tính lại hàng loạt mục đã chọn'})
              });
              okCount++;
            }catch{failCount++;}
          }
          await reloadDetail();
          setSelectedIds(new Set());
          notify(failCount?`Đã tính lại ${okCount}/${targets.length} nhân sự (${failCount} lỗi).`:`Đã tính lại tự động cho ${okCount} nhân sự đã chọn.`,failCount?'error':'success');
        }finally{
          setBusy(false);
        }
      }
    });
  };

  const openAuditModal=async()=>{
    if(!activeId)return;
    setOpenAudit(true);
    setAuditState({loading:true,error:'',items:[]});
    try{
      const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/audit`);
      setAuditState({loading:false,error:'',items:r.items||r.logs||[]});
    }catch(e){
      setAuditState({loading:false,error:e.message||'Không thể tải nhật ký thay đổi.',items:[]});
    }
  };

  const openPayslip=async item=>{
    try{
      const id=item.manage_id||item.id;
      const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}/payslip`);
      setPayslip({
        ...r,
        employee:{...r.employee,...item.employee},
        item:{...r.item,...item},
        period:{...r.period,...detail?.period}
      });
    }catch(e){notify(e.message,'error')}
  };

  // Sorting, Selection, Views helpers
  const toggleSort=key=>{
    setSortState(prev=>prev.key===key?{key,dir:prev.dir==='asc'?'desc':'asc'}:{key,dir:key==='full_name'?'asc':'desc'});
    setPage(1);
  };

  const toggleAlertFilter=key=>{
    setAlertFilter(prev=>prev===key?'':key);
    setPage(1);
  };

  const toggleSelectOne=id=>{
    setSelectedIds(prev=>{
      const next=new Set(prev);
      if(next.has(id))next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const allPageSelected=pageItems.length>0&&pageItems.every(x=>selectedIds.has(itemKey(x)));
  const somePageSelected=pageItems.some(x=>selectedIds.has(itemKey(x)));
  const toggleSelectPage=()=>{
    setSelectedIds(prev=>{
      const next=new Set(prev);
      if(allPageSelected){
        pageItems.forEach(x=>next.delete(itemKey(x)));
      }else{
        pageItems.forEach(x=>next.add(itemKey(x)));
      }
      return next;
    });
  };

  const toggleDeptCollapse=dept=>{
    setCollapsedDepts(prev=>{
      const next=new Set(prev);
      if(next.has(dept))next.delete(dept);
      else next.add(dept);
      return next;
    });
  };

  const applySavedView=viewId=>{
    setActiveViewId(viewId);
    if(!viewId){
      setQuery('');
      setDeptFilter('');
      setEmpStatusFilter('all');
      setModeFilter('all');
      setAlertFilter('');
      setGroupByDept(false);
      setSortState({key:'full_name',dir:'asc'});
      setShowCols({...DEFAULT_OPTIONAL_COLS});
      setPageSize(25);
      setPage(1);
      return;
    }
    const found=savedViews.find(v=>v.id===viewId);
    if(!found)return;
    setQuery(found.query||'');
    setDeptFilter(found.deptFilter||'');
    setEmpStatusFilter(found.empStatusFilter||'all');
    setModeFilter(found.modeFilter||'all');
    setAlertFilter(found.alertFilter||'');
    setGroupByDept(Boolean(found.groupByDept));
    setSortState(found.sortState||{key:'full_name',dir:'asc'});
    setShowCols({...DEFAULT_OPTIONAL_COLS,...(found.showCols||{})});
    setPageSize(Number(found.pageSize)||25);
    setPage(1);
    notify(`Đã áp dụng chế độ xem "${found.name}".`);
  };

  const saveCurrentView=e=>{
    e.preventDefault();
    const name=newViewName.trim();
    if(!name)return;
    const entry={
      id:`view_${Date.now()}`,
      name,
      query,
      deptFilter,
      empStatusFilter,
      modeFilter,
      alertFilter,
      groupByDept,
      sortState,
      showCols,
      pageSize
    };
    const next=[...savedViews.filter(v=>v.name.toLowerCase()!==name.toLowerCase()),entry];
    setSavedViews(next);
    setActiveViewId(entry.id);
    try{localStorage.setItem(SAVED_VIEWS_KEY,JSON.stringify(next));}catch{}
    setNewViewName('');
    setOpenSaveViewModal(false);
    notify(`Đã lưu chế độ xem "${name}".`);
  };

  const deleteActiveView=()=>{
    if(!activeViewId)return;
    const target=savedViews.find(v=>v.id===activeViewId);
    const next=savedViews.filter(v=>v.id!==activeViewId);
    setSavedViews(next);
    setActiveViewId('');
    try{localStorage.setItem(SAVED_VIEWS_KEY,JSON.stringify(next));}catch{}
    if(target)notify(`Đã xóa chế độ xem "${target.name}".`);
  };

  const resetAllFilters=()=>{
    setQuery('');
    setDeptFilter('');
    setEmpStatusFilter('all');
    setModeFilter('all');
    setAlertFilter('');
    setActiveViewId('');
    setPage(1);
  };

  const hasActiveFilters=Boolean(query.trim()||deptFilter||empStatusFilter!=='all'||modeFilter!=='all'||alertFilter);

  if(!summary)return <Loading/>;
  const activeSettings=detail?.settings||globalSettings||LEGAL_DEFAULTS_2026;
  const periodSnapshotRaw=period?.settings_snapshot||period?.payroll_settings_snapshot||detail?.settings_snapshot||activeSettings;
  const settingsSnapshot=normalizeSettings(periodSnapshotRaw);
  const periodVersionLabel=period?.settings_snapshot?.version||period?.payroll_settings_snapshot?.version||settingsSnapshot.version||activeSettings?.version||LEGAL_DEFAULTS_2026.version;
  const settingVersions=extractSettingsVersions(activeSettings,detail);

  const kpiStatusTag=isDraft
    ?{label:'Nháp / Tạm tính',tone:'warning'}
    :isLocked
      ?{label:'Đã chốt',tone:'success'}
      :{label:(PERIOD_STATUS_META[periodStatus]?.label||'Đang xử lý'),tone:'neutral'};

  const headcountDelta=computeMomDelta(items.length,previousPeriod?.total_employee,previousPeriod,true);
  const grossDelta=computeMomDelta(reconciliation.totalGross,previousPeriod?.total_gross,previousPeriod);
  const deductionDelta=computeMomDelta(reconciliation.totalDeduction,previousPeriod?.total_deduction,previousPeriod);
  const netDelta=computeMomDelta(reconciliation.totalNet,previousPeriod?.total_net,previousPeriod);

  const visibleOptionalCount=OPTIONAL_COL_OPTIONS.filter(c=>showCols[c.key]).length;
  const totalTableCols=8+visibleOptionalCount; // checkbox + emp + applied + days + gross + deduction + net + actions + optional
  const periodExportCode=formatPeriodCode(period||'').replace(/[^A-Za-z0-9_-]/g,'_');

  return <>
    {toast&&<Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={()=>setToast(null)}/>}
    <PageHeader title="Bảng lương & phiếu lương" subtitle="Quy trình 4 bước: đồng bộ công, rà soát thiếu dữ liệu, chốt công & tính lương, duyệt phát hành." actions={<>
      <div className="payroll-menu-wrap" ref={legalPopoverRef}>
        <button
          type="button"
          className="btn ghost small"
          aria-expanded={openLegalPopover}
          onClick={()=>setOpenLegalPopover(v=>!v)}
          title="Xem thông số pháp lý đang áp dụng"
        >
          <span>{periodVersionLabel}</span>
          <Info size={14}/>
        </button>
        {openLegalPopover&&<div className="payroll-popover" style={{minWidth:295,padding:12}} role="dialog" aria-label="Thông số pháp lý 2026">
          <div className="payroll-popover-head">
            <strong>{periodVersionLabel} · Hiệu lực {settingsSnapshot.effective_from||'2026-01-01'}</strong>
          </div>
          <div style={{fontSize:12.5,display:'grid',gap:4,color:'var(--muted)',marginBottom:8}}>
            <div>Vùng {settingsSnapshot.region||1} · Sàn BHXH: <strong style={{color:'var(--text)'}}>{money(settingsSnapshot.si_floor)}</strong></div>
            <div>GTGC: <strong style={{color:'var(--text)'}}>{money(settingsSnapshot.personal_deduction)}</strong> / bản thân · <strong style={{color:'var(--text)'}}>{money(settingsSnapshot.dependent_deduction)}</strong> / NPT</div>
            <div>Biểu thuế: <strong style={{color:'var(--text)'}}>Lũy tiến 5 bậc 2026</strong></div>
          </div>
          {(has('payroll.view')||canManage)&&<button type="button" className="btn ghost small" style={{width:'100%'}} onClick={()=>{setOpenLegalPopover(false);loadSettings();setOpenSettings(true);}}>
            <Settings2 size={14}/> Mở cấu hình pháp lý
          </button>}
        </div>}
      </div>
      {canManage&&<button type="button" className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus/> Tạo kỳ lương</button>}
    </>}/>

    <section className="payroll-period-strip" style={{maxWidth:'100%',minWidth:0}}>
      {periods.map(p=><button
        key={periodKey(p)}
        type="button"
        style={{maxWidth:'min(340px, 100%)',flex:'0 0 auto',boxSizing:'border-box'}}
        className={`payroll-period-card ${String(activeId)===String(periodKey(p))?'active':''}`}
        onClick={()=>setActiveId(periodKey(p))}
      >
        <span><CalendarDays/></span>
        <div>
          <strong>{formatPeriodName(p)}</strong>
          <small>{formatPeriodCode(p)} · {(PERIOD_STATUS_META[p.status]||PERIOD_STATUS_META.draft).label}</small>
        </div>
        <em>{p.total_employee||0} NV</em>
      </button>)}
    </section>

    {!periods.length&&<section className="card" style={{padding:'36px 24px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
      <div style={{width:52,height:52,borderRadius:14,background:'var(--primary-soft)',color:'var(--primary)',display:'grid',placeItems:'center'}}><WalletCards size={24}/></div>
      <div>
        <h3 style={{margin:'0 0 6px',fontSize:17}}>Chưa có kỳ lương nào</h3>
        <p style={{margin:0,color:'var(--muted)',fontSize:13.5,maxWidth:460}}>Tạo kỳ lương đầu tiên để hệ thống tự động nạp danh sách nhân sự, đồng bộ công &amp; OT và tính toán bảng lương.</p>
      </div>
      {canManage&&<button type="button" className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus size={16}/> Tạo kỳ lương đầu tiên</button>}
    </section>}

    {activeId&&detailLoading&&!period&&<PayrollSkeleton/>}

    {activeId&&!detailLoading&&detailError&&!period&&<section className="card" style={{padding:'28px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
      <Empty title="Không thể tải chi tiết kỳ lương" detail={detailError}/>
      <button type="button" className="btn primary" onClick={()=>reloadDetail().catch(e=>setDetailError(e.message))}><RefreshCw size={15}/> Thử tải lại</button>
    </section>}

    {period&&<>
      <section className="payroll-summary-grid">
        <PayrollStat
          label="Nhân sự"
          value={items.length}
          icon={UsersRound}
          tone="info"
          tip="Tổng số nhân sự đang có dòng lương trong kỳ hiện tại."
          delta={headcountDelta}
        />
        <PayrollStat
          label="Tổng Gross"
          value={money(reconciliation.totalGross)}
          icon={WalletCards}
          tone="primary"
          statusTag={kpiStatusTag}
          tip="Gross = Lương theo ngày công + Phụ cấp hiệu lực + Tiền tăng ca (OT) + Thưởng + Thu nhập khác."
          delta={grossDelta}
        />
        <PayrollStat
          label="Khấu trừ"
          value={money(reconciliation.totalDeduction)}
          icon={Calculator}
          tone="warning"
          tip="Khấu trừ = BHXH (8%) + BHYT (1,5%) + BHTN (1%) + Thuế TNCN + Tạm ứng + Khấu trừ khác."
          delta={deductionDelta}
        />
        <PayrollStat
          label="Thực lãnh"
          value={money(reconciliation.totalNet)}
          icon={Save}
          tone="success"
          statusTag={kpiStatusTag}
          tip="Thực lãnh = max(0, Tổng Gross − Tổng khấu trừ). Trường hợp khấu trừ vượt Gross được giới hạn tối thiểu 0 ₫."
          delta={netDelta}
        />
      </section>

      <PeriodBoardStatus board={period}/>
      {isDraft&&period?.can_lock_attendance_by_date===false&&<div className="payroll-policy-note" role="status">
        <Lock/>
        <span><strong>Chưa thể chốt công:</strong> {period?.lock_attendance_blocked_reason}</span>
      </div>}

      {isDraft&&<div className="payroll-policy-note payroll-banner-draft" role="status">
        <TriangleAlert/>
        <span>
          <strong>Tạm tính (Chưa chốt công):</strong> Bảng lương đang ở trạng thái nháp và chưa chính thức. Số liệu Gross / Thực lãnh chỉ mang tính tạm tính, chưa phát hành tới nhân viên cho đến khi hoàn tất chốt công và duyệt bảng lương.
        </span>
      </div>}

      {isLocked&&<div className="payroll-policy-note payroll-banner-locked" role="status">
        <Lock/>
        <span>
          <strong>Kỳ lương đã khóa chỉnh sửa ({(PERIOD_STATUS_META[periodStatus]||{}).label||periodStatus}):</strong> Dữ liệu ngày công, khấu trừ và đồng bộ đang được khóa để bảo toàn kỳ lương. Nếu cần điều chỉnh, hãy bấm <strong>Mở khóa</strong> và nhập lý do bắt buộc.
        </span>
      </div>}

      {reconciliation.hasGap&&<div className="payroll-policy-note" role="status">
        <Info/>
        <span>
          <strong>Đối soát Gross − Khấu trừ ({money(reconciliation.rawNetSum)}) vs Thực lãnh ({money(reconciliation.totalNet)}):</strong> chênh {money(reconciliation.diff)} do {reconciliation.clampedCount>0?`${reconciliation.clampedCount} nhân sự có tổng khấu trừ vượt Gross được giới hạn thực lãnh tối thiểu 0 ₫`:'giới hạn thực lãnh tối thiểu 0 ₫ ở từng phiếu lương'}.
        </span>
      </div>}

      {(()=>{
        const stdDays=Number(period.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS;
        const calDays=period.calendar_work_days??computeCalendarStandardWorkDays(period.salary_month,period.salary_year);
        if(Math.abs(stdDays-calDays)<=1e-6)return null;
        return <div className="payroll-policy-note" role="status" style={{background:'#fffbeb',borderColor:'#fde68a',color:'#92400e'}}>
          <TriangleAlert/>
          <span>
            <strong>Chênh lệch công lịch tháng {String(period.salary_month||'').padStart(2,'0')}/{period.salary_year}:</strong> Công thực tế theo lịch (T2–T6 + ½ T7) là <strong>{calDays} ngày</strong>, khác với công chuẩn áp dụng cho kỳ lương là <strong>{stdDays} ngày</strong>.
          </span>
        </div>;
      })()}

      {Array.isArray(detail?.resigned_leave_payouts)&&detail.resigned_leave_payouts.length>0&&<div className="payroll-policy-note" role="status" style={{flexDirection:'column',alignItems:'stretch',gap:8,background:'#eff6ff',borderColor:'#bfdbfe',color:'#1e3a8a'}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <Info size={16}/>
          <span>
            <strong>Thanh toán phép năm chưa nghỉ cho nhân sự nghỉ việc ({detail.resigned_leave_payouts.length} NV)</strong> — Khoản 3 Điều 113 BLLĐ 2019 &amp; Khoản 3 Điều 67 NĐ 145/2020/NĐ-CP (căn cứ lương HĐ tháng trước liền kề; hiển thị tham chiếu, không tự động sửa công thức thuế/BH).
          </span>
        </div>
        <div style={{display:'grid',gap:6,fontSize:12.5}}>
          {detail.resigned_leave_payouts.map(rp=><div key={rp.employee_id} style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap',padding:'6px 10px',borderRadius:8,background:'rgba(255,255,255,0.75)',border:'1px solid #dbeafe'}}>
            <span>
              <strong>{rp.full_name}</strong> ({rp.employee_code||`#${rp.employee_id}`}) · Nghỉ việc: {fmtDate(rp.termination_date)} · Còn <strong>{rp.remaining_unused_days} ngày</strong> phép năm
            </span>
            <span>
              Lương HĐ tháng {rp.preceding_month||'liền kề'}: <strong>{money(rp.preceding_contract_salary)}</strong> / {rp.standard_work_days} ngày → Thanh toán: <strong style={{color:'#1d4ed8'}}>{money(rp.payout_amount)}</strong>
            </span>
          </div>)}
        </div>
      </div>}

      <section className="card payroll-workspace">
        <div className="card-head payroll-workspace-head">
          <div>
            <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
              <h3 style={{margin:0}}>{formatPeriodName(period)}</h3>
              <PeriodStatusBadge status={periodStatus}/>
            </div>
            <p>Công chuẩn {period.standard_work_days||DEFAULT_STANDARD_WORK_DAYS} ngày (công lịch T2–T6 + ½ T7: {period.calendar_work_days??computeCalendarStandardWorkDays(period.salary_month,period.salary_year)} ngày) · mọi điều chỉnh thủ công đều ghi lý do kế toán &amp; nhật ký.</p>
          </div>
          <div className="payroll-tools">
            {canManage&&<div className="payroll-menu-wrap" ref={syncMenuRef}>
              <button
                type="button"
                className="btn ghost small"
                disabled={busy||isLocked}
                aria-expanded={openSyncMenu}
                aria-haspopup="menu"
                onClick={()=>setOpenSyncMenu(v=>!v)}
              >
                <RefreshCw size={15}/> Cập nhật dữ liệu <ChevronDown size={14}/>
              </button>
              {openSyncMenu&&<div className="payroll-popover payroll-export-menu" role="menu">
                <button type="button" role="menuitem" onClick={()=>{setOpenSyncMenu(false);syncEmployees();}}>
                  <UsersRound size={15}/>
                  <span><strong>Đồng bộ nhân sự</strong><small>Cập nhật hồ sơ &amp; lương cơ bản mới nhất vào kỳ</small></span>
                </button>
                <button type="button" role="menuitem" onClick={()=>{setOpenSyncMenu(false);syncAttendance();}}>
                  <CalendarDays size={15}/>
                  <span><strong>Đồng bộ công &amp; OT</strong><small>Lấy ngày công thực tế &amp; tăng ca từ Chấm công</small></span>
                </button>
                {items.length>0&&<button type="button" role="menuitem" onClick={()=>{setOpenSyncMenu(false);recalculate();}}>
                  <Calculator size={15}/>
                  <span><strong>Tính lại theo quy định</strong><small>Áp dụng lại công thức BHXH/TNCN cho cả kỳ</small></span>
                </button>}
              </div>}
            </div>}

            {canManage&&periodStatus==='draft'&&<button type="button" className="btn primary small" disabled={busy||period.can_lock_attendance_by_date===false} aria-disabled={busy||period.can_lock_attendance_by_date===false} title={period.lock_attendance_blocked_reason||'Chốt bảng công tháng'} onClick={lockAttendance}><Lock size={15}/> Chốt công</button>}
            {canManage&&periodStatus==='attendance_locked'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('calculated')}><CheckCircle2 size={15}/> Xác nhận đã tính</button>}
            {canManage&&periodStatus==='calculated'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('approved')}><ShieldCheck size={15}/> Duyệt bảng lương</button>}
            {canManage&&periodStatus==='approved'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('paid')}><WalletCards size={15}/> Đánh dấu đã chi</button>}
            {canManage&&canUnlock&&<button type="button" className="btn ghost small" disabled={busy} onClick={()=>setOpenUnlock(true)} title="Mở lại bảng công hoặc bảng lương"><Unlock size={15}/> {periodStatus==='attendance_locked'?'Mở lại bảng công':'Mở khóa'}</button>}

            <div className="payroll-menu-wrap" ref={moreMenuRef}>
              <button
                type="button"
                className="btn ghost small"
                aria-expanded={openMoreMenu}
                aria-haspopup="menu"
                onClick={()=>setOpenMoreMenu(v=>!v)}
              >
                <span>Thêm</span> <ChevronDown size={14}/>
              </button>
              {openMoreMenu&&<div className="payroll-popover payroll-export-menu" role="menu">
                {items.length>0&&<button
                  type="button"
                  role="menuitem"
                  onClick={()=>{
                    setOpenMoreMenu(false);
                    exportPayrollCsv(sortedItems,`TH79_BangLuong_${periodExportCode}.csv`);
                    notify(`Đã xuất Excel bảng lương (${sortedItems.length} nhân sự).`);
                  }}
                >
                  <FileSpreadsheet size={15}/>
                  <span><strong>Xuất Excel bảng lương</strong><small>CSV UTF-8 kèm lý do điều chỉnh ({sortedItems.length} NV)</small></span>
                </button>}
                {items.length>0&&<a
                  role="menuitem"
                  href={apiUrl(`/payroll/periods/${encodeURIComponent(activeId)}/export-bank`)}
                  onClick={()=>setOpenMoreMenu(false)}
                >
                  <Banknote size={15}/>
                  <span><strong>Xuất CSV ngân hàng</strong><small>Danh sách chuyển khoản có thực lãnh &gt; 0</small></span>
                </a>}
                <button type="button" role="menuitem" onClick={()=>{setOpenMoreMenu(false);openAuditModal();}}>
                  <History size={15}/>
                  <span><strong>Nhật ký thay đổi</strong><small>Theo dõi người sửa, thời điểm &amp; lý do</small></span>
                </button>
                {canManage&&canUnlock&&<button type="button" role="menuitem" onClick={()=>{setOpenMoreMenu(false);setOpenUnlock(true);}}>
                  <Unlock size={15}/>
                  <span><strong>Mở khóa kỳ lương</strong><small>Cho phép chỉnh sửa lại công hoặc bảng lương</small></span>
                </button>}
              </div>}
            </div>
          </div>
        </div>

        {/* 4-step workflow bar */}
        <div className="payroll-stepper" aria-label="Quy trình 4 bước kỳ lương">
          <div className={`payroll-step ${items.length>0?'is-done':'is-active'}`}>
            <span className="payroll-step-num">1</span>
            <div><strong>Đồng bộ công &amp; NS</strong><small>{items.length>0?`${items.length} nhân sự đã nạp`:'Chưa nạp nhân sự'}</small></div>
          </div>
          <div className={`payroll-step ${alertCounts.incompleteCount===0&&items.length>0?'is-done':alertCounts.incompleteCount>0?'is-warn':''}`}>
            <span className="payroll-step-num">2</span>
            <div><strong>Rà soát thiếu dữ liệu</strong><small>{alertCounts.incompleteCount>0?`${alertCounts.incompleteCount} hồ sơ cần bổ sung`:'Đã đủ dữ liệu'}</small></div>
          </div>
          <div className={`payroll-step ${['approved','paid','closed'].includes(periodStatus)?'is-done':periodStatus!=='draft'?'is-active':''}`}>
            <span className="payroll-step-num">3</span>
            <div><strong>Chốt công &amp; Tính lương</strong><small>{periodStatus==='draft'?'Đang tạm tính':'Đã chốt / tính'}</small></div>
          </div>
          <div className={`payroll-step ${['paid','closed'].includes(periodStatus)?'is-done':periodStatus==='approved'?'is-active':''}`}>
            <span className="payroll-step-num">4</span>
            <div><strong>Duyệt &amp; Chi trả</strong><small>{(PERIOD_STATUS_META[periodStatus]||{}).label||'Chờ duyệt'}</small></div>
          </div>
        </div>

        {!items.length?<div style={{padding:'36px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
          <div style={{width:52,height:52,borderRadius:14,background:'var(--primary-soft)',color:'var(--primary)',display:'grid',placeItems:'center'}}><Calculator size={24}/></div>
          <div>
            <h4 style={{margin:'0 0 6px',fontSize:16}}>Kỳ {formatPeriodName(period)} chưa có dữ liệu bảng lương</h4>
            <p style={{margin:0,color:'var(--muted)',fontSize:13.5,maxWidth:500}}>
              {canManage
                ?'Chưa có dòng lương nào được tạo cho kỳ này. Bấm nút bên dưới để nạp nhân sự đang làm việc, đồng bộ công & OT và tính lương tự động.'
                :'Chưa có dòng lương nào được khởi tạo cho kỳ này. Vui lòng liên hệ bộ phận Kế toán / Nhân sự để tính lương.'}
            </p>
          </div>
          {canManage&&!isLocked&&<div style={{display:'flex',gap:10,flexWrap:'wrap',justifyContent:'center',marginTop:4}}>
            <button type="button" className="btn primary" disabled={busy} onClick={syncEmployees}><UsersRound size={16}/> {busy?'Đang xử lý...':'Nạp nhân sự & Khởi tạo lương'}</button>
            <button type="button" className="btn ghost" disabled={busy} onClick={syncAttendance}><CalendarDays size={16}/> Đồng bộ công &amp; OT ngay</button>
          </div>}
        </div>:<>
          {/* Compact Search, Scope Chips & Tùy chỉnh Popover */}
          <div className="payroll-toolbar">
            <div className="payroll-toolbar-row">
              <label className="search-box payroll-search">
                <Search size={16}/>
                <input
                  value={query}
                  onChange={e=>{setQuery(e.target.value);setPage(1);}}
                  placeholder="Tìm họ tên (có/không dấu), mã NV, phòng ban..."
                  aria-label="Tìm nhân viên trong bảng lương"
                />
                {query&&<button type="button" className="payroll-input-clear" aria-label="Xóa tìm kiếm" onClick={()=>{setQuery('');setPage(1);}}><X size={14}/></button>}
              </label>

              <div className="payroll-alert-bar" style={{border:0,padding:0,background:'transparent'}} role="group" aria-label="Lọc nhanh">
                {alertCounts.readyCount>0&&alertCounts.incompleteCount>0&&<button
                  type="button"
                  className={`payroll-alert-pill ${effectiveReadyOnly?'active':''}`}
                  onClick={()=>{setAlertFilter('');setModeFilter('all');setListScope('ready');setPage(1);}}
                >
                  <span>Đủ dữ liệu</span><em>{alertCounts.readyCount}</em>
                </button>}
                <button
                  type="button"
                  className={`payroll-alert-pill ${!effectiveReadyOnly&&!alertFilter&&modeFilter==='all'?'active':''}`}
                  onClick={()=>{setAlertFilter('');setModeFilter('all');setListScope('all');setPage(1);}}
                >
                  <span>Tất cả</span><em>{items.length}</em>
                </button>
                {alertCounts.incompleteCount>0&&<button
                  type="button"
                  className={`payroll-alert-pill tone-warning ${alertFilter==='incomplete'?'active':''}`}
                  onClick={()=>{setAlertFilter(alertFilter==='incomplete'?'':'incomplete');setPage(1);}}
                >
                  <AlertTriangle size={13}/><span>Thiếu dữ liệu</span><em>{alertCounts.incompleteCount}</em>
                </button>}
                {alertCounts.missingNameCount>0&&<button
                  type="button"
                  className={`payroll-alert-pill tone-danger ${alertFilter==='missing_name'?'active':''}`}
                  onClick={()=>toggleAlertFilter('missing_name')}
                >
                  <span>Chưa có tên</span><em>{alertCounts.missingNameCount}</em>
                </button>}
                {alertCounts.manualCount>0&&<button
                  type="button"
                  className={`payroll-alert-pill tone-info ${alertFilter==='manual'?'active':''}`}
                  onClick={()=>toggleAlertFilter('manual')}
                >
                  <span>Chỉnh tay</span><em>{alertCounts.manualCount}</em>
                </button>}
                {(alertCounts.warningCount>0||alertCounts.disputeCount>0)&&<button
                  type="button"
                  className={`payroll-alert-pill tone-danger ${alertFilter==='disputed'||alertFilter==='warning'?'active':''}`}
                  onClick={()=>toggleAlertFilter(alertCounts.disputeCount>0?'disputed':'warning')}
                >
                  <span>{alertCounts.disputeCount>0?'Khiếu nại':'Cảnh báo'}</span>
                  <em>{alertCounts.disputeCount>0?alertCounts.disputeCount:alertCounts.warningCount}</em>
                </button>}
              </div>

              <div className="payroll-menu-wrap" ref={customMenuRef} style={{marginLeft:'auto'}}>
                <button
                  type="button"
                  className={`btn ghost small ${openCustomMenu||hasActiveFilters||groupByDept?'active':''}`}
                  aria-expanded={openCustomMenu}
                  aria-haspopup="true"
                  onClick={()=>setOpenCustomMenu(v=>!v)}
                >
                  <Columns3 size={14}/> Tùy chỉnh ({visibleOptionalCount}) <ChevronDown size={13}/>
                </button>
                {openCustomMenu&&<div className="payroll-popover" style={{minWidth:290,padding:12,display:'grid',gap:10}} role="dialog" aria-label="Tùy chỉnh hiển thị & bộ lọc">
                  <div className="payroll-popover-head" style={{margin:0}}>
                    <strong>Lọc &amp; hiển thị</strong>
                    {(hasActiveFilters||groupByDept)&&<button type="button" className="link-btn" style={{fontSize:11.5}} onClick={()=>{resetAllFilters();setGroupByDept(false);}}>Đặt lại</button>}
                  </div>
                  <label style={{display:'grid',gap:4,fontSize:12}}>
                    <span>Phòng ban</span>
                    <select className="payroll-select compact" value={deptFilter} onChange={e=>{setDeptFilter(e.target.value);setPage(1);}}>
                      <option value="">Tất cả phòng ban ({departmentOptions.length})</option>
                      {departmentOptions.map(d=><option key={d} value={d}>{d}</option>)}
                    </select>
                  </label>
                  <label style={{display:'grid',gap:4,fontSize:12}}>
                    <span>Loại hợp đồng</span>
                    <select className="payroll-select compact" value={empStatusFilter} onChange={e=>{setEmpStatusFilter(e.target.value);setPage(1);}}>
                      <option value="all">Tất cả hình thức</option>
                      <option value="active">Chính thức</option>
                      <option value="probation">Thử việc</option>
                    </select>
                  </label>
                  <label className="payroll-col-option" style={{padding:'4px 0'}}>
                    <input type="checkbox" checked={groupByDept} onChange={e=>setGroupByDept(e.target.checked)}/>
                    <span>Nhóm bảng theo phòng ban</span>
                  </label>
                  <div style={{borderTop:'1px solid var(--border)',paddingTop:8,display:'grid',gap:4}}>
                    <div style={{display:'flex',justifyContent:'space-between',fontSize:12}}>
                      <strong>Cột mở rộng</strong>
                      <button type="button" className="link-btn" style={{fontSize:11.5}} onClick={()=>setShowCols({...DEFAULT_OPTIONAL_COLS})}>Mặc định 7 cột</button>
                    </div>
                    {OPTIONAL_COL_OPTIONS.map(opt=><label key={opt.key} className="payroll-col-option" style={{padding:'4px 0'}}>
                      <input type="checkbox" checked={Boolean(showCols[opt.key])} onChange={e=>setShowCols(prev=>({...prev,[opt.key]:e.target.checked}))}/>
                      <span>{opt.label}</span>
                    </label>)}
                  </div>
                  <div style={{borderTop:'1px solid var(--border)',paddingTop:8,display:'grid',gap:6}}>
                    <span style={{fontSize:12,fontWeight:600}}>Chế độ xem đã lưu</span>
                    <div style={{display:'flex',gap:6}}>
                      <select className="payroll-select compact" style={{flex:1}} value={activeViewId} onChange={e=>applySavedView(e.target.value)}>
                        <option value="">Mặc định</option>
                        {savedViews.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
                      </select>
                      <button type="button" className="btn ghost small" onClick={()=>{setOpenCustomMenu(false);setNewViewName('');setOpenSaveViewModal(true);}}><Bookmark size={13}/> Lưu</button>
                      {activeViewId&&<button type="button" className="icon-button small" title="Xóa chế độ xem" onClick={deleteActiveView}><Trash2 size={13}/></button>}
                    </div>
                  </div>
                </div>}
              </div>
            </div>
          </div>

          {/* Collapsible Thiếu dữ liệu group (prevents scrolling past 62 incomplete 0đ rows) */}
          {effectiveReadyOnly&&incompleteItems.length>0&&<div className="payroll-incomplete-box">
            <button
              type="button"
              className="payroll-incomplete-head"
              aria-expanded={showIncompleteBox}
              onClick={()=>setShowIncompleteBox(v=>!v)}
            >
              <span style={{display:'inline-flex',alignItems:'center',gap:8,fontSize:13,fontWeight:700}}>
                <AlertTriangle size={15}/>
                Thiếu dữ liệu ({incompleteItems.length} nhân sự chưa có tên, lương cơ bản hoặc công)
              </span>
              <span style={{fontSize:12,fontWeight:600}}>{showIncompleteBox?'Thu gọn ▲':'Xem danh sách ▼'}</span>
            </button>
            {showIncompleteBox&&<div className="payroll-incomplete-list">
              {incompleteItems.map(item=>{
                const empName=resolveEmployeeName(item);
                const empCode=resolveEmployeeCode(item);
                const missing=getMissingFieldsForItem(item);
                return <div key={`inc-${itemKey(item)}`} className="payroll-incomplete-row">
                  <div>
                    <strong>{empName||`Chưa có tên (#${item.employee_id})`}</strong>
                    <span style={{color:'var(--muted)',marginLeft:8,fontSize:12}}>{empCode||`#${item.employee_id}`} · {missing.join(' · ')}</span>
                  </div>
                  <div style={{display:'flex',gap:8,alignItems:'center'}}>
                    <button type="button" className="btn ghost small" onClick={()=>setDrawerItemId(itemKey(item))}>Mở chi tiết</button>
                    <Link className="btn primary small" to={resolveEmployeeProfilePath(item)}>Bổ sung lương cơ bản →</Link>
                  </div>
                </div>;
              })}
            </div>}
          </div>}

          {/* Sticky Bulk Action Bar */}
          {selectedIds.size>0&&<div className="payroll-bulk-bar" role="region" aria-label="Thao tác hàng loạt bảng lương">
            <div className="payroll-bulk-info">
              <CheckCircle2 size={16}/>
              <strong>Đã chọn {selectedIds.size} nhân sự</strong>
            </div>
            <div className="payroll-bulk-actions">
              <button
                type="button"
                className="btn ghost small"
                onClick={()=>{
                  const chosen=items.filter(x=>selectedIds.has(itemKey(x)));
                  exportPayrollCsv(chosen,`TH79_BangLuong_Chon_${chosen.length}NV_${periodExportCode}.csv`);
                  notify(`Đã xuất Excel ${chosen.length} nhân sự đã chọn.`);
                }}
              >
                <FileSpreadsheet size={14}/> Xuất Excel mục chọn
              </button>
              {canManage&&!isLocked&&<button type="button" className="btn primary small" disabled={busy} onClick={bulkRecalculateSelected}>
                <RefreshCw size={14}/> Tính lại mục chọn
              </button>}
              <button type="button" className="btn ghost small" onClick={()=>setSelectedIds(new Set())}>
                <X size={14}/> Bỏ chọn
              </button>
            </div>
          </div>}

          {/* Mobile Card View (<= 768px) */}
          <div className="payroll-mobile-cards">
            {pageItems.map(item=><PayrollMobileCard
              key={`mob-${itemKey(item)}`}
              item={item}
              isDraft={isDraft}
              selected={selectedIds.has(itemKey(item))}
              onToggleSelect={()=>toggleSelectOne(itemKey(item))}
              onOpenDetail={()=>setDrawerItemId(itemKey(item))}
              onOpenPayslip={()=>openPayslip(item)}
            />)}
            {!pageItems.length&&<Empty title="Không tìm thấy nhân viên phù hợp" detail="Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc."/>}
          </div>

          {/* Desktop Table View (> 768px) */}
          <div className="table-wrap payroll-table-wrap">
            <table className="payroll-detail-table">
              <thead>
                <tr>
                  <th className="payroll-check-col sticky-check">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả nhân sự trên trang này"
                      checked={allPageSelected}
                      ref={el=>{if(el)el.indeterminate=!allPageSelected&&somePageSelected;}}
                      onChange={toggleSelectPage}
                    />
                  </th>
                  <th className="payroll-person-head sticky-emp" aria-sort={sortState.key==='full_name'?(sortState.dir==='asc'?'ascending':'descending'):'none'}>
                    <SortHeaderButton label="Nhân viên" field="full_name" sortState={sortState} onSort={toggleSort}/>
                  </th>
                  <th className="num">Lương áp dụng</th>
                  <th aria-sort={sortState.key==='actual_work_days'?(sortState.dir==='asc'?'ascending':'descending'):'none'}>
                    <SortHeaderButton label="Ngày công" field="actual_work_days" sortState={sortState} onSort={toggleSort}/>
                  </th>
                  {showCols.allowances&&<th className="num">Phụ cấp</th>}
                  {showCols.overtime&&<th className="num">Tăng ca (OT)</th>}
                  <th className="num" aria-sort={sortState.key==='gross_salary'?(sortState.dir==='asc'?'ascending':'descending'):'none'}>
                    <SortHeaderButton label={isDraft?'Gross (Tạm tính)':'Thu nhập (Gross)'} field="gross_salary" sortState={sortState} onSort={toggleSort} align="right"/>
                  </th>
                  {showCols.advance&&<th className="num">Tạm ứng</th>}
                  <th className="num" aria-sort={sortState.key==='total_deduction'?(sortState.dir==='asc'?'ascending':'descending'):'none'}>
                    <SortHeaderButton label="Khấu trừ" field="total_deduction" sortState={sortState} onSort={toggleSort} align="right"/>
                  </th>
                  <th className="num" aria-sort={sortState.key==='net_salary'?(sortState.dir==='asc'?'ascending':'descending'):'none'}>
                    <SortHeaderButton label={isDraft?'Thực lãnh (Tạm tính)':'Thực lãnh'} field="net_salary" sortState={sortState} onSort={toggleSort} align="right"/>
                  </th>
                  {showCols.employer_si&&<th className="num">BH DN đóng</th>}
                  {showCols.feedback&&<th>Phản hồi NV</th>}
                  <th className="num actions-col sticky-right">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {groupByDept&&groupedPageSections
                  ?groupedPageSections.map(group=>{
                    const collapsed=collapsedDepts.has(group.dept);
                    const stats=deptSubtotals.get(group.dept)||{count:group.rows.length,gross:0,net:0};
                    return <Fragment key={`grp-${group.dept}`}>
                      <tr className="payroll-dept-row">
                        <td colSpan={totalTableCols}>
                          <button
                            type="button"
                            className="payroll-dept-toggle"
                            aria-expanded={!collapsed}
                            onClick={()=>toggleDeptCollapse(group.dept)}
                          >
                            {collapsed?<ChevronRight size={15}/>:<ChevronDown size={15}/>}
                            <Building2 size={14}/>
                            <strong>{group.dept}</strong>
                            <span className="payroll-dept-pill">{stats.count} NV</span>
                            <span className="payroll-dept-subtotals">
                              Gross: <b>{money(stats.gross)}</b> · Thực lãnh: <b className="net">{money(stats.net)}</b>
                            </span>
                          </button>
                        </td>
                      </tr>
                      {!collapsed&&group.rows.map(item=><PayrollRow
                        key={itemKey(item)}
                        item={item}
                        selected={selectedIds.has(itemKey(item))}
                        onToggleSelect={()=>toggleSelectOne(itemKey(item))}
                        showCols={showCols}
                        canEdit={canManage}
                        isLocked={isLocked}
                        busy={busy}
                        canViewSensitive={canViewSensitive}
                        onRequestWorkDaysChange={(nextDays,revert)=>setWorkDaysReasonModal({item,nextDays,revert})}
                        onUndo={()=>undoItem(item)}
                        onRestoreAuto={()=>saveItem(item,{force_auto:true,manual_deductions:false})}
                        openPayslip={()=>openPayslip(item)}
                        openDrawer={()=>setDrawerItemId(itemKey(item))}
                      />)}
                    </Fragment>;
                  })
                  :pageItems.map(item=><PayrollRow
                    key={itemKey(item)}
                    item={item}
                    selected={selectedIds.has(itemKey(item))}
                    onToggleSelect={()=>toggleSelectOne(itemKey(item))}
                    showCols={showCols}
                    canEdit={canManage}
                    isLocked={isLocked}
                    busy={busy}
                    canViewSensitive={canViewSensitive}
                    onRequestWorkDaysChange={(nextDays,revert)=>setWorkDaysReasonModal({item,nextDays,revert})}
                    onUndo={()=>undoItem(item)}
                    onRestoreAuto={()=>saveItem(item,{force_auto:true,manual_deductions:false})}
                    openPayslip={()=>openPayslip(item)}
                    openDrawer={()=>setDrawerItemId(itemKey(item))}
                  />)}
              </tbody>
            </table>
            {!pageItems.length&&<Empty title="Không tìm thấy nhân viên phù hợp" detail="Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc."/>}
          </div>

          {/* Pagination Footer */}
          {sortedItems.length>0&&<div className="payroll-pagination">
            <div className="payroll-page-meta">
              <span>
                Hiển thị <strong>{pageStart+1}–{Math.min(pageStart+pageItems.length,sortedItems.length)}</strong> / <strong>{sortedItems.length}</strong> nhân sự
              </span>
              <label className="payroll-pagesize">
                <span>Mỗi trang</span>
                <select value={pageSize} onChange={e=>{setPageSize(Number(e.target.value)||25);setPage(1);}}>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </label>
            </div>
            <div className="payroll-page-controls">
              <button type="button" className="btn ghost small" disabled={safePage<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} aria-label="Trang trước">
                <ChevronLeft size={15}/> Trước
              </button>
              <span className="payroll-page-indicator">Trang {safePage} / {totalPages}</span>
              <button type="button" className="btn ghost small" disabled={safePage>=totalPages} onClick={()=>setPage(p=>Math.min(totalPages,p+1))} aria-label="Trang sau">
                Sau <ChevronRight size={15}/>
              </button>
            </div>
          </div>}
        </>}
      </section>
    </>}

    {/* Slide-Over Detail Drawer (460px right panel) */}
    {activeDrawerItem&&<PayrollDetailDrawer
      item={activeDrawerItem}
      isDraft={isDraft}
      isLocked={isLocked}
      canManage={canManage}
      prorateAllowances={settingsSnapshot.prorate_allowances!==false}
      busy={busy}
      onClose={()=>setDrawerItemId(null)}
      onSave={async patch=>{
        const ok=await saveItem(activeDrawerItem,patch);
        if(ok)notify('Đã cập nhật chi tiết lương.');
        return ok;
      }}
      onUndo={()=>undoItem(activeDrawerItem)}
      onRestoreAuto={()=>saveItem(activeDrawerItem,{force_auto:true,manual_deductions:false})}
      onOpenPayslip={()=>openPayslip(activeDrawerItem)}
      onResolveDispute={note=>resolveDispute(activeDrawerItem,note)}
    />}

    <Modal open={openSaveViewModal} onClose={()=>setOpenSaveViewModal(false)} title="Lưu chế độ xem bảng lương">
      <form className="form-stack modal-form" onSubmit={saveCurrentView}>
        <label>
          Tên chế độ xem
          <input
            autoFocus
            required
            maxLength={60}
            value={newViewName}
            onChange={e=>setNewViewName(e.target.value)}
            placeholder="VD: Phòng Kỹ thuật · Thử việc · Đang khiếu nại..."
          />
        </label>
        <p style={{margin:0,fontSize:12.5,color:'var(--muted)'}}>
          Lưu lại từ khóa tìm kiếm, bộ lọc phòng ban/trạng thái/cảnh báo, nhóm phòng ban, thứ tự sắp xếp, cột tùy chọn và số dòng/trang vào trình duyệt này.
        </p>
        <div className="modal-actions">
          <button type="button" className="btn ghost" onClick={()=>setOpenSaveViewModal(false)}>Hủy</button>
          <button type="submit" className="btn primary" disabled={!newViewName.trim()}><Bookmark size={15}/> Lưu chế độ xem</button>
        </div>
      </form>
    </Modal>

    <Modal open={openPeriod} onClose={()=>setOpenPeriod(false)} title="Tạo kỳ lương">
      <PeriodForm initialSettings={normalizeSettings(activeSettings)} done={async id=>{setOpenPeriod(false);if(!id)return;await loadSummary(false);setActiveId(String(id));notify('Đã tạo kỳ lương và tự nạp nhân sự.')}} onCancel={()=>setOpenPeriod(false)}/>
    </Modal>

    <Modal open={openSettings} onClose={()=>setOpenSettings(false)} title="Mặc định pháp lý 2026" wide>
      <SettingsForm
        initial={activeSettings}
        periodVersion={period?periodVersionLabel:null}
        versions={settingVersions}
        canEdit={canEditSettings}
        done={async()=>{setOpenSettings(false);notify('Đã lưu phiên bản cấu hình.');await loadSettings();if(activeId)await reloadDetail()}}
        onCancel={()=>setOpenSettings(false)}
      />
    </Modal>

    <Modal open={openUnlock} onClose={()=>setOpenUnlock(false)} title={`Mở khóa kỳ lương — ${formatPeriodName(period)}`}>
      {openUnlock&&<UnlockPeriodForm
        currentStatus={periodStatus}
        allowedTargets={period?.allowed_unlock_targets}
        onCancel={()=>setOpenUnlock(false)}
        onSubmit={async payload=>{
          setBusy(true);
          try{
            const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/unlock`,{method:'POST',body:JSON.stringify(payload)});
            setOpenUnlock(false);
            notify(r?.message||'Đã mở khóa kỳ lương.');
            await reloadDetail();
          }catch(e){
            notify(e.message||'Không thể mở khóa kỳ lương.','error');
            throw e;
          }finally{
            setBusy(false);
          }
        }}
      />}
    </Modal>

    <Modal open={openAudit} onClose={()=>setOpenAudit(false)} title={`Nhật ký thay đổi — ${formatPeriodName(period)}`} wide>
      <AuditLogPanel state={auditState} onReload={openAuditModal}/>
    </Modal>

    <Modal open={Boolean(confirmDialog)} onClose={()=>setConfirmDialog(null)} title={confirmDialog?.title||'Xác nhận thao tác'}>
      {confirmDialog&&<div className="form-stack">
        <p style={{margin:0,lineHeight:1.55,fontSize:14}}>{confirmDialog.message}</p>
        <div className="modal-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={()=>setConfirmDialog(null)}>Hủy</button>
          <button
            type="button"
            className={`btn ${confirmDialog.tone==='danger'?'danger':'primary'}`}
            disabled={busy}
            onClick={async()=>{
              const action=confirmDialog.onConfirm;
              setConfirmDialog(null);
              if(action)await action();
            }}
          >
            {confirmDialog.confirmLabel||'Xác nhận'}
          </button>
        </div>
      </div>}
    </Modal>

    <Modal open={Boolean(workDaysReasonModal)} onClose={()=>{workDaysReasonModal?.revert?.();setWorkDaysReasonModal(null);}} title="Lý do điều chỉnh ngày công">
      {workDaysReasonModal&&<WorkDaysReasonForm
        item={workDaysReasonModal.item}
        nextDays={workDaysReasonModal.nextDays}
        onCancel={()=>{workDaysReasonModal.revert?.();setWorkDaysReasonModal(null);}}
        onSubmit={async payload=>{
          const target=workDaysReasonModal.item;
          const ok=await saveItem(target,payload);
          if(ok){
            notify(`Đã lưu ngày công và lý do cho ${resolveEmployeeName(target)||`NV #${target.employee_id}`}.`);
            setWorkDaysReasonModal(null);
          }else{
            workDaysReasonModal.revert?.();
          }
          return ok;
        }}
      />}
    </Modal>

    <PayslipModal data={payslip} onClose={()=>setPayslip(null)} notify={notify}/>
  </>;
}

function SortHeaderButton({label,field,sortState,onSort,align='left'}){
  const active=sortState.key===field;
  const Icon=active?(sortState.dir==='asc'?ArrowUp:ArrowDown):ArrowUpDown;
  return <button
    type="button"
    className={`payroll-sort-btn ${active?'active':''} ${align==='right'?'align-right':''}`}
    onClick={()=>onSort(field)}
  >
    <span>{label}</span>
    <Icon size={13} aria-hidden="true"/>
  </button>;
}

function FeedbackBadge({status,note}){
  const meta=FEEDBACK_META[status];
  if(!meta)return <span className="payroll-fb-muted">Chờ XN</span>;
  return <span className={`badge ${meta.tone}`} title={note||meta.label}>{meta.label}</span>;
}

function PayrollRow({item,selected,onToggleSelect,showCols,canEdit,isLocked,busy,canViewSensitive,onRequestWorkDaysChange,onUndo,onRestoreAuto,openPayslip,openDrawer}){
  const e=item.employee||{};
  const age=canViewSensitive?employeeAge(e.date_of_birth):null;
  const manualFields=manualDeductionFields(item);
  const isManual=Boolean(item.manual_deductions)||manualFields.length>0;
  const canMutate=canEdit&&!isLocked;
  const canUndo=canMutate&&Boolean(item.has_previous_snapshot||item.previous_snapshot);
  const [openMenu,setOpenMenu]=useState(false);
  const menuRef=useRef(null);
  const triggerRef=useRef(null);
  const portalRef=useRef(null);
  const [menuPos,setMenuPos]=useState(null);
  useEffect(()=>{
    if(!openMenu)return;
    const place=()=>{
      const rect=triggerRef.current?.getBoundingClientRect();
      if(!rect)return;
      const menuW=224,menuH=156,gap=6;
      const flipUp=rect.bottom+gap+menuH>window.innerHeight-12&&rect.top-gap-menuH>12;
      const left=Math.max(12,Math.min(window.innerWidth-menuW-12,rect.right-menuW));
      setMenuPos({top:flipUp?Math.max(12,rect.top-gap-menuH):rect.bottom+gap,left,flipUp});
    };
    place();
    const close=ev=>{
      if(menuRef.current?.contains(ev.target)||portalRef.current?.contains(ev.target))return;
      setOpenMenu(false);
    };
    const onKey=ev=>{if(ev.key==='Escape')setOpenMenu(false);};
    const onScroll=()=>setOpenMenu(false);
    document.addEventListener('mousedown',close);
    document.addEventListener('keydown',onKey);
    window.addEventListener('resize',place);
    window.addEventListener('scroll',onScroll,true);
    return()=>{
      document.removeEventListener('mousedown',close);
      document.removeEventListener('keydown',onKey);
      window.removeEventListener('resize',place);
      window.removeEventListener('scroll',onScroll,true);
    };
  },[openMenu]);
  const [draftDays,setDraftDays]=useState(String(item.actual_work_days??0));
  useEffect(()=>{setDraftDays(String(item.actual_work_days??0));},[item.actual_work_days]);

  const commitWorkDays=()=>{
    if(!canMutate||missingIdentity)return;
    const orig=Number(item.actual_work_days??0);
    const parsed=Number(draftDays);
    if(draftDays===''||Number.isNaN(parsed)||parsed<0){
      setDraftDays(String(orig));
      return;
    }
    const std=Math.max(1,Number(item.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS);
    if(Math.abs(parsed-orig)<=1e-6){
      setDraftDays(String(orig));
      return;
    }
    if(parsed>std*2||Math.abs(parsed*100-Math.round(parsed*100))>1e-6){
      setDraftDays(String(orig));
      onRequestWorkDaysChange(orig,()=>setDraftDays(String(orig)));
      return;
    }
    onRequestWorkDaysChange(parsed,()=>setDraftDays(String(orig)));
  };
  const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
  const displayNet=Math.max(0,Number(item.net_salary??rawNet)||0);
  const isClamped=rawNet<0;
  const positionText=e.position_name||item.position_name||'';
  const deptText=e.department_name||item.department_name||'';
  const hasWarn=Boolean(item.below_si_floor)||(Number(item.negative_net_deficit)||0)>0||isClamped;
  const isProbation=getEmploymentStatus(item)==='probation';
  const empName=resolveEmployeeName(item);
  const empCode=resolveEmployeeCode(item);
  const profilePath=resolveEmployeeProfilePath(item);
  const missingIdentity=!empName;
  const avatarSrc=e.avatar_cloudinary_secure_url||e.face_image||'';

  return <tr className={`${isManual?'manual-deduction-row':''} ${selected?'payroll-row-selected':''}`}>
    <td className="payroll-check-col sticky-check">
      <input
        type="checkbox"
        checked={selected}
        onChange={onToggleSelect}
        aria-label={`Chọn ${empName||`NV #${item.employee_id}`}`}
      />
    </td>
    <td className="payroll-person sticky-emp">
      <div className="payroll-person-row" style={{display:'flex',alignItems:'center',gap:10}}>
        {avatarSrc
          ?<img className="mini-avatar-img" src={avatarSrc} alt={empName||'Nhân viên'} style={{width:32,height:32,borderRadius:'50%',objectFit:'cover',flexShrink:0}}/>
          :<span className="mini-avatar" style={{flexShrink:0}}>{initials(empName||`NV${item.employee_id}`)}</span>}
        <div style={{minWidth:0,flex:1}}>
          <div className="payroll-person-top">
            <button type="button" className="payroll-emp-trigger" onClick={openDrawer}>
              <strong>{empName||`Chưa có tên (#${item.employee_id})`}</strong>
            </button>
            {missingIdentity&&<span className="payroll-mini-tag danger">Chưa có tên</span>}
            {isProbation&&<span className="payroll-mini-tag probation">Thử việc</span>}
            {isManual&&<span className="payroll-mode-badge manual">Chỉnh tay</span>}
            {hasWarn&&<span className="payroll-mini-tag warn" title={item.below_si_floor?'Mức đóng BHXH dưới sàn tối thiểu vùng':'Khấu trừ vượt Gross'}>!</span>}
          </div>
          <small>
            {empCode||`#${item.employee_id}`}{deptText?` · ${deptText}`:''}{positionText?` · ${positionText}`:''}{age!==null?` · ${age}t`:''}
            {missingIdentity&&<> · <Link className="link-btn" style={{fontSize:11.5}} to={profilePath}>Bổ sung hồ sơ →</Link></>}
          </small>
        </div>
      </div>
    </td>
    <td className="money-cell applied"><strong>{money(item.applied_salary)}</strong></td>
    <td className="payroll-days-cell">
      {canEdit
        ?<div className="payroll-days-inline">
            <input
              className="payroll-number days"
              type="number"
              min="0"
              step="0.01"
              disabled={isLocked||busy||missingIdentity}
              title={missingIdentity?'Nhân viên chưa có tên — vui lòng bổ sung hồ sơ trước khi tính lương':isLocked?'Kỳ lương đang khóa chỉnh sửa':'Nhập ngày công thực tế (tối đa 2 số lẻ), nhập lý do kế toán khi xác nhận'}
              value={draftDays}
              onWheel={ev=>ev.currentTarget.blur()}
              onChange={ev=>setDraftDays(ev.target.value)}
              onBlur={commitWorkDays}
              onKeyDown={ev=>{if(ev.key==='Enter'){ev.preventDefault();ev.currentTarget.blur();}else if(ev.key==='Escape'){setDraftDays(String(item.actual_work_days??0));ev.currentTarget.blur();}}}
            />
            <span>/ {item.standard_work_days||DEFAULT_STANDARD_WORK_DAYS}</span>
          </div>
        :<span>{item.actual_work_days??0} / {item.standard_work_days||DEFAULT_STANDARD_WORK_DAYS}</span>}
    </td>
    {showCols.allowances&&<td className="money-cell">{money(getEffectiveAllowance(item))}</td>}
    {showCols.overtime&&<td className="money-cell">
      <span>{money(item.overtime_pay||0)}</span>
      {Number(item.overtime_hours||0)>0&&<small className="block">{item.overtime_hours}h OT</small>}
    </td>}
    <td className="money-cell gross"><strong>{money(item.gross_salary)}</strong></td>
    {showCols.advance&&<td className="money-cell">{money(item.advance_deduction||0)}</td>}
    <td className="money-cell"><strong>{money(item.total_deduction)}</strong></td>
    <td className="money-cell net">
      <strong>{money(displayNet)}</strong>
      {isClamped&&<small title="Khấu trừ vượt Gross, thực lãnh được giữ ở mức 0 ₫">Âm {money(Math.abs(rawNet))} → giữ 0 ₫</small>}
      {!showCols.feedback&&(isLocked||item.payslip_feedback_status)&&<small style={{display:'block',marginTop:2}}>
        {item.payslip_feedback_status?(FEEDBACK_META[item.payslip_feedback_status]?.label||item.payslip_feedback_status):'Chờ nhân viên XN'}
      </small>}
    </td>
    {showCols.employer_si&&<td className="money-cell">{money(getEmployerInsuranceTotal(item))}</td>}
    {showCols.feedback&&<td><FeedbackBadge status={item.payslip_feedback_status} note={item.payslip_feedback_note}/></td>}
    <td className="sticky-right">
      <div className="payroll-row-menu-wrap" ref={menuRef}>
        <button type="button" className="btn ghost small" onClick={openDrawer}>Chi tiết</button>
        <button
          ref={triggerRef}
          type="button"
          className="icon-button small"
          aria-label="Thao tác khác"
          aria-haspopup="menu"
          aria-expanded={openMenu}
          onClick={()=>setOpenMenu(v=>!v)}
        >
          <MoreHorizontal size={15}/>
        </button>
        {openMenu&&menuPos&&createPortal(
          <div
            ref={portalRef}
            className="payroll-popover payroll-export-menu payroll-row-portal-menu"
            style={{top:menuPos.top,left:menuPos.left}}
            role="menu"
          >
            <button type="button" role="menuitem" onClick={()=>{setOpenMenu(false);openPayslip();}}>
              <Eye size={15}/>
              <span><strong>Xem phiếu lương PDF</strong></span>
            </button>
            {canUndo&&<button type="button" role="menuitem" disabled={busy} onClick={()=>{setOpenMenu(false);onUndo();}}>
              <RotateCcw size={15}/>
              <span><strong>Hoàn tác thay đổi</strong></span>
            </button>}
            {canMutate&&isManual&&<button type="button" role="menuitem" disabled={busy} onClick={()=>{setOpenMenu(false);onRestoreAuto();}}>
              <RefreshCw size={15}/>
              <span><strong>Khôi phục tự động</strong></span>
            </button>}
          </div>,
          document.body
        )}
      </div>
    </td>
  </tr>;
}

function PayrollMobileCard({item,isDraft,selected,onToggleSelect,onOpenDetail,onOpenPayslip}){
  const e=item.employee||{};
  const empName=resolveEmployeeName(item);
  const empCode=resolveEmployeeCode(item);
  const profilePath=resolveEmployeeProfilePath(item);
  const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
  const displayNet=Math.max(0,Number(item.net_salary??rawNet)||0);
  const isManual=Boolean(item.manual_deductions)||manualDeductionFields(item).length>0;
  const dept=getDepartmentName(item);
  return <article className={`payroll-mobile-card ${selected?'selected':''}`}>
    <div className="pmc-head">
      <label className="pmc-check">
        <input type="checkbox" checked={selected} onChange={onToggleSelect} aria-label={`Chọn ${empName||''}`}/>
      </label>
      <span className="mini-avatar">{initials(empName||`NV${item.employee_id}`)}</span>
      <div className="pmc-emp">
        <strong>{empName||`Chưa có tên (#${item.employee_id})`}</strong>
        <small>{empCode||`#${item.employee_id}`} · {dept}{!empName&&<> · <Link className="link-btn" to={profilePath}>Bổ sung hồ sơ</Link></>}</small>
      </div>
      <div className="pmc-badges">
        {!empName&&<span className="payroll-mini-tag danger">Chưa có tên</span>}
        {isManual&&<span className="payroll-mode-badge manual">Chỉnh tay</span>}
        {item.payslip_feedback_status&&<FeedbackBadge status={item.payslip_feedback_status} note={item.payslip_feedback_note}/>}
      </div>
    </div>
    <div className="pmc-metrics">
      <div><small>Ngày công</small><strong>{item.actual_work_days??0} / {item.standard_work_days||DEFAULT_STANDARD_WORK_DAYS}</strong></div>
      <div><small>{isDraft?'Gross (Tạm tính)':'Gross'}</small><strong>{money(item.gross_salary)}</strong></div>
      <div><small>Khấu trừ</small><strong className="warn">{money(item.total_deduction)}</strong></div>
      <div><small>{isDraft?'Thực lãnh (Tạm tính)':'Thực lãnh'}</small><strong className="net">{money(displayNet)}</strong></div>
    </div>
    <div className="pmc-actions">
      <button type="button" className="btn ghost" onClick={onOpenDetail}><Calculator size={16}/> Chi tiết</button>
      <button type="button" className="btn primary" onClick={onOpenPayslip}><Eye size={16}/> Phiếu lương</button>
    </div>
  </article>;
}

function PayrollDetailDrawer({item,isDraft,isLocked,canManage,prorateAllowances=true,busy,onClose,onSave,onUndo,onRestoreAuto,onOpenPayslip,onResolveDispute}){
  const e=item.employee||{};
  const empName=resolveEmployeeName(item);
  const empCode=resolveEmployeeCode(item);
  const profilePath=resolveEmployeeProfilePath(item);
  const missingIdentity=!empName;
  const [resolutionNote,setResolutionNote]=useState('');
  const [resolving,setResolving]=useState(false);
  const manualFields=manualDeductionFields(item);
  const isManual=Boolean(item.manual_deductions)||manualFields.length>0;
  const canUndo=canManage&&!isLocked&&Boolean(item.has_previous_snapshot||item.previous_snapshot);
  const isProbation=getEmploymentStatus(item)==='probation';
  const fbStatus=item.payslip_feedback_status||'';
  const pitModeLabel=item.pit_mode==='flat_10_probation'
    ?'TNCN 10% (Thử việc / HĐ < 3T)'
    :'TNCN Lũy tiến 5 bậc';

  const handleResolve=async()=>{
    setResolving(true);
    try{
      await onResolveDispute(resolutionNote.trim());
      setResolutionNote('');
    }finally{
      setResolving(false);
    }
  };

  return <div className="payroll-drawer-backdrop" onMouseDown={ev=>ev.target===ev.currentTarget&&onClose()} role="dialog" aria-modal="true" aria-label={`Chi tiết lương ${empName||''}`}>
    <aside className="payroll-drawer">
      <div className="payroll-drawer-head">
        <div className="payroll-drawer-title">
          <span className="mini-avatar">{initials(empName||`NV${item.employee_id}`)}</span>
          <div>
            <h3>{empName||`Chưa có tên (#${item.employee_id})`}</h3>
            <small>{empCode||`#${item.employee_id}`} · {getDepartmentName(item)}{e.position_name||item.position_name?` · ${e.position_name||item.position_name}`:''}</small>
          </div>
        </div>
        <button type="button" className="icon-button" aria-label="Đóng chi tiết" onClick={onClose}><X size={18}/></button>
      </div>

      <div className="payroll-drawer-body">
        {missingIdentity&&<div className="form-error" role="alert" style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <span>Bản ghi chưa có họ tên nhân viên. Vui lòng bổ sung hồ sơ trước khi tính lương.</span>
          <Link className="btn ghost small" to={profilePath}>Mở hồ sơ nhân sự →</Link>
        </div>}
        {/* Statutory flags */}
        <div className="payroll-drawer-flags" aria-label="Cờ pháp lý & bảo hiểm">
          <span className={`payroll-flag-chip ${isProbation?'warning':'neutral'}`}>
            {isProbation?'Thử việc':'Chính thức'}
          </span>
          <span className="payroll-flag-chip info">{pitModeLabel}</span>
          {item.below_si_floor&&<span className="payroll-flag-chip danger">Dưới sàn BHXH</span>}
          {item.si_exempt_reason&&<span className="payroll-flag-chip warning">Miễn BH: {SI_EXEMPT_LABELS[item.si_exempt_reason]||item.si_exempt_reason}</span>}
          {Number(item.exempt_ot_pay||0)>0&&<span className="payroll-flag-chip success">OT miễn thuế: {money(item.exempt_ot_pay)}</span>}
          {Number(item.negative_net_deficit||0)>0&&<span className="payroll-flag-chip danger">Thiếu khấu trừ: {money(item.negative_net_deficit)}</span>}
          {isManual&&<span className="payroll-flag-chip warning">Đang chỉnh tay BH/TNCN</span>}
        </div>

        {/* Employee Payslip Feedback block */}
        {(fbStatus||isLocked)&&<div className={`payroll-drawer-feedback tone-${fbStatus||'neutral'}`}>
          <div className="pdf-top">
            <span className="pdf-label">
              {fbStatus==='disputed'?<MessageSquareWarning size={15}/>:<FileCheck2 size={15}/>}
              <strong>Phản hồi phiếu lương</strong>
            </span>
            <FeedbackBadge status={fbStatus} note={item.payslip_feedback_note}/>
          </div>
          {fbStatus==='confirmed'&&<p>Nhân viên đã xác nhận số liệu chính xác{item.payslip_feedback_at?` lúc ${fmtDateTime(item.payslip_feedback_at)}`:''}.</p>}
          {fbStatus==='disputed'&&<>
            <p className="pdf-quote">“{item.payslip_feedback_note||'Nhân viên gửi thắc mắc về phiếu lương.'}”</p>
            {item.payslip_feedback_at&&<small>Gửi lúc {fmtDateTime(item.payslip_feedback_at)}</small>}
            {canManage&&<div className="pdf-resolve-box">
              <input
                type="text"
                maxLength={300}
                value={resolutionNote}
                onChange={ev=>setResolutionNote(ev.target.value)}
                placeholder="Ghi chú hướng xử lý (tùy chọn)..."
              />
              <button type="button" className="btn primary small" disabled={resolving||busy} onClick={handleResolve}>
                <Check size={14}/> {resolving?'Đang xử lý...':'Đánh dấu đã xử lý'}
              </button>
            </div>}
          </>}
          {fbStatus==='resolved'&&<p>
            Đã xử lý{item.payslip_feedback_resolved_by?` bởi ${item.payslip_feedback_resolved_by}`:''}
            {item.payslip_feedback_resolution?`: ${item.payslip_feedback_resolution}`:'.'}
          </p>}
          {!fbStatus&&isLocked&&<p>Nhân viên chưa bấm xác nhận phiếu lương trên cổng cá nhân.</p>}
        </div>}

        {/* Quick actions strip */}
        <div className="payroll-drawer-quick">
          <button type="button" className="btn ghost small" onClick={onOpenPayslip}><Eye size={14}/> Xem phiếu lương PDF</button>
          {canUndo&&<button type="button" className="btn ghost small" disabled={busy} onClick={onUndo}><RotateCcw size={14}/> Hoàn tác</button>}
          {canManage&&!isLocked&&isManual&&<button type="button" className="btn ghost small" disabled={busy} onClick={onRestoreAuto}><RefreshCw size={14}/> Khôi phục tự động</button>}
        </div>

        {/* Accounting Adjustment Reason History */}
        {Array.isArray(item.adjustment_logs)&&item.adjustment_logs.length>0&&<div style={{border:'1px solid var(--border)',borderRadius:10,padding:'10px 12px',background:'var(--bg-subtle, #f8fafc)'}}>
          <div style={{display:'flex',alignItems:'center',gap:6,marginBottom:8}}>
            <History size={14}/>
            <strong style={{fontSize:13}}>Lịch sử lý do điều chỉnh ({item.adjustment_logs.length})</strong>
          </div>
          <div style={{display:'grid',gap:8,maxHeight:190,overflowY:'auto'}}>
            {item.adjustment_logs.slice().reverse().map((adj,idx)=><div key={`${adj.field}-${adj.at||idx}`} style={{fontSize:12.5,borderBottom:'1px dashed var(--border)',paddingBottom:6}}>
              <div style={{display:'flex',justifyContent:'space-between',gap:8,flexWrap:'wrap'}}>
                <strong>{adj.label||ADJUSTMENT_FIELD_LABELS[adj.field]||adj.field}: {formatAdjustmentValue(adj.field,adj.old_value)} → {formatAdjustmentValue(adj.field,adj.new_value)}</strong>
                <span style={{color:'var(--muted)',fontSize:11.5}}>{adj.actor||'—'}{adj.at?` · ${fmtDateTime(adj.at)}`:''}</span>
              </div>
              <div style={{marginTop:2}}>Lý do: <span>{adj.reason}</span></div>
              {adj.proof_data_url&&<a href={adj.proof_data_url} download={adj.proof_file_name||'minh-chung'} target="_blank" rel="noreferrer" className="link-btn" style={{fontSize:11.5,display:'inline-flex',alignItems:'center',gap:4,marginTop:2}}>
                <Paperclip size={12}/> {adj.proof_file_name||'Xem tệp minh chứng'}
              </a>}
            </div>)}
          </div>
        </div>}

        {/* Inline PayrollItemForm */}
        <PayrollItemForm
          key={`${itemKey(item)}-${item.updated_at||item.net_salary||0}`}
          item={item}
          isDraft={isDraft}
          isLocked={!canManage||isLocked||missingIdentity}
          prorateAllowances={prorateAllowances}
          compact
          onCancel={onClose}
          done={async patch=>{await onSave(patch);}}
        />
      </div>
    </aside>
  </div>;
}

function PayrollSkeleton(){
  return <div className="payroll-skeleton" role="status" aria-busy="true" aria-label="Đang tải chi tiết kỳ lương">
    <div className="payroll-summary-grid">
      {[0,1,2,3].map(i=><div className="card payroll-stat skeleton-box" key={i}>
        <span className="skeleton-bar skeleton-icon"/>
        <div style={{flex:1,display:'flex',flexDirection:'column',gap:8}}>
          <span className="skeleton-bar" style={{width:'48%',height:11}}/>
          <span className="skeleton-bar" style={{width:'78%',height:22}}/>
          <span className="skeleton-bar" style={{width:'58%',height:10}}/>
        </div>
      </div>)}
    </div>
    <section className="card" style={{padding:18,display:'flex',flexDirection:'column',gap:14}}>
      <div style={{display:'flex',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
        <span className="skeleton-bar" style={{width:240,height:24}}/>
        <div style={{display:'flex',gap:8}}>
          <span className="skeleton-bar" style={{width:110,height:34,borderRadius:9}}/>
          <span className="skeleton-bar" style={{width:120,height:34,borderRadius:9}}/>
        </div>
      </div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
        {[0,1,2,3,4].map(i=><span key={i} className="skeleton-bar" style={{width:140,height:32,borderRadius:999}}/>)}
      </div>
      <div className="skeleton-rows">
        {[0,1,2,3,4,5].map(i=><div className="skeleton-row" key={i}>
          <span className="skeleton-bar skeleton-avatar"/>
          <div className="skeleton-row-main">
            <span className="skeleton-bar skeleton-line-lg"/>
            <span className="skeleton-bar skeleton-line-sm"/>
          </div>
          <span className="skeleton-bar skeleton-badge"/>
        </div>)}
      </div>
    </section>
  </div>;
}

function manualDeductionFields(item){
  const explicit=item.manual_deduction_fields||item.manually_edited_fields||item.manual_fields;
  if(Array.isArray(explicit))return explicit.filter(field=>DEDUCTION_FIELDS.includes(field));
  if(explicit&&typeof explicit==='object')return DEDUCTION_FIELDS.filter(field=>explicit[field]);
  return item.manual_deductions?STATUTORY_DEDUCTION_FIELDS:[];
}

function PayrollItemForm({item,isDraft,isLocked,prorateAllowances=true,compact=false,done,onCancel}){
  const [f,setF]=useState({
    actual_work_days:item.actual_work_days??0,
    allowance_total:item.allowance_total??0,
    overtime_hours:item.overtime_hours??0,
    overtime_pay:item.overtime_pay??0,
    bonus:item.bonus??0,
    other_income:item.other_income??0,
    tax_dependents:item.tax_dependents??0,
    social_insurance_employee:item.social_insurance_employee??0,
    health_insurance_employee:item.health_insurance_employee??0,
    unemployment_insurance_employee:item.unemployment_insurance_employee??0,
    personal_income_tax:item.personal_income_tax??0,
    advance_deduction:item.advance_deduction??0,
    other_deduction:item.other_deduction??0,
    note:item.note||''
  });
  const [reason,setReason]=useState('');
  const [proof,setProof]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const reasonRef=useRef(null);

  const modifiedAdjustments=useMemo(()=>detectModifiedAdjustmentFields(item,f),[item,f]);
  const needsReason=modifiedAdjustments.length>0;

  const standardDays=Math.max(1,Number(item.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS);
  const actualDays=Math.max(0,Number(f.actual_work_days)||0);
  const salaryByDays=Math.round((Number(item.applied_salary)||0)*Math.min(actualDays,standardDays*2)/standardDays);
  const rawAllowance=Number(f.allowance_total)||0;
  const effectiveAllowance=actualDays<=0?0:(prorateAllowances?Math.round(rawAllowance*Math.min(1,actualDays/standardDays)):rawAllowance);
  const previewGross=salaryByDays+effectiveAllowance+(Number(f.overtime_pay)||0)+(Number(f.bonus)||0)+(Number(f.other_income)||0);
  const previewDeduction=ALL_DEDUCTION_FIELDS.reduce((sum,key)=>sum+(Number(f[key])||0),0);
  const previewNet=Math.max(0,previewGross-previewDeduction);

  const set=(k,v)=>{
    setF(x=>({...x,[k]:v}));
    setError('');
  };

  const setDeduction=(field,value)=>{
    const amount=Number(value)||0;
    const current=Number(f[field])||0;
    const gross=Math.max(0,previewGross);
    const total=ALL_DEDUCTION_FIELDS.reduce((sum,key)=>sum+(key===field?amount:Number(f[key])||0),0);
    if(amount>gross&&amount>current){setError(`${DEDUCTION_LABELS[field]} không được vượt Gross tạm tính (${money(gross)}).`);return}
    if(total>gross&&amount>current){setError(`Tổng khấu trừ không được vượt Gross tạm tính (${money(gross)}).`);return}
    set(field,value);
  };

  const submit=async e=>{
    e.preventDefault();
    if(isLocked){setError('Kỳ lương đang khóa, không thể lưu thay đổi.');return}
    for(const field of ['actual_work_days','allowance_total','overtime_hours','overtime_pay','bonus','other_income',...ALL_DEDUCTION_FIELDS]){
      if(!isValidNumber(f[field],{min:0,max:1_000_000_000_000})){setError('Ngày công, giờ OT, thu nhập và khấu trừ phải là số không âm hợp lệ.');return}
    }
    const workDays=Number(f.actual_work_days);
    if(Math.abs(workDays*100-Math.round(workDays*100))>1e-6||workDays>standardDays*2){setError('Ngày công tối đa 2 chữ số thập phân và không vượt quá 2 lần công chuẩn.');return}
    if(Math.abs(Number(f.overtime_hours)*4-Math.round(Number(f.overtime_hours)*4))>1e-6){setError('Giờ OT phải theo bước 0,25 giờ.');return}
    if(!isValidNumber(f.tax_dependents,{min:0,max:100,integer:true})){setError('Số người phụ thuộc phải là số nguyên từ 0 đến 100.');return}

    const gross=Math.max(0,previewGross);
    const totalDeduction=ALL_DEDUCTION_FIELDS.reduce((sum,field)=>sum+(Number(f[field])||0),0);
    const exceedsGross=ALL_DEDUCTION_FIELDS.find(field=>(Number(f[field])||0)>gross);
    if(exceedsGross){setError(`${DEDUCTION_LABELS[exceedsGross]} không được vượt Gross tạm tính (${money(gross)}).`);return}
    if(totalDeduction>gross){setError(`Tổng khấu trừ (${money(totalDeduction)}) không được vượt Gross tạm tính (${money(gross)}).`);return}

    const trimmedReason=reason.trim();
    if(needsReason&&trimmedReason.length<MIN_ADJUSTMENT_REASON_LENGTH){
      setError(`Vui lòng nhập lý do điều chỉnh cho kế toán (tối thiểu ${MIN_ADJUSTMENT_REASON_LENGTH} ký tự).`);
      reasonRef.current?.focus();
      return;
    }

    // Build payload cleanly: ONLY include statutory deduction keys that the user actually modified
    // so editing bonus/advance/note never freezes manual_deductions = true!
    const payload={
      actual_work_days:Number(f.actual_work_days)||0,
      allowance_total:Number(f.allowance_total)||0,
      overtime_hours:Number(f.overtime_hours)||0,
      overtime_pay:Number(f.overtime_pay)||0,
      bonus:Number(f.bonus)||0,
      other_income:Number(f.other_income)||0,
      tax_dependents:Number(f.tax_dependents)||0,
      advance_deduction:Number(f.advance_deduction)||0,
      note:f.note,
      ...(trimmedReason?{reason:trimmedReason}:{}),
      ...(proof?{proof_data_url:proof.dataUrl,proof_file_name:proof.fileName}:{})
    };
    for(const field of DEDUCTION_FIELDS){
      const nextVal=Number(f[field])||0;
      const initialVal=Number(item[field])||0;
      if(nextVal!==initialVal){
        payload[field]=nextVal;
      }
    }

    setError('');
    setBusy(true);
    try{await done(payload)}finally{setBusy(false)}
  };

  return <form className={`form-stack payroll-item-editor ${compact?'is-drawer-form':''}`} noValidate onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="pe-header-card">
      {!compact&&<div className="pe-emp">
        <span className="pe-avatar"><Calculator size={18}/></span>
        <div>
          <strong>{resolveEmployeeName(item)||`Chưa có tên (#${item.employee_id})`}</strong>
          <small>{resolveEmployeeCode(item)||`#${item.employee_id}`} · Mức áp dụng: {money(item.applied_salary)} / {standardDays} công</small>
        </div>
      </div>}
      <div className="pe-live-kpis">
        <div><small>{isDraft?'Gross tạm tính':'Gross'}</small><strong>{money(previewGross)}</strong></div>
        <div><small>Tổng khấu trừ</small><strong className="ded">{money(previewDeduction)}</strong></div>
        <div className="net-pill"><small>{isDraft?'Thực lãnh tạm tính':'Thực lãnh'}</small><strong>{money(previewNet)}</strong></div>
      </div>
    </div>

    <div className="pe-grid">
      <section className="pe-section">
        <div className="pe-section-head">
          <h4>Công &amp; Thu nhập</h4>
          <small>Lương theo công: {money(salaryByDays)} · Phụ cấp tính lương: {money(effectiveAllowance)}{rawAllowance>0&&effectiveAllowance!==rawAllowance?` (từ ${money(rawAllowance)} × ${actualDays}/${standardDays})`:''}</small>
        </div>
        <div className="pe-fields-grid">
          <label>Ngày công thực tế<input type="number" min="0" step="0.01" disabled={isLocked} value={f.actual_work_days} onWheel={e=>e.currentTarget.blur()} onChange={e=>set('actual_work_days',e.target.value)}/></label>
          <label>Phụ cấp kỳ này<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.allowance_total} onChange={v=>set('allowance_total',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Số người phụ thuộc<input type="number" min="0" step="1" disabled={isLocked} value={f.tax_dependents} onWheel={e=>e.currentTarget.blur()} onChange={e=>set('tax_dependents',e.target.value)}/></label>
          <label>Giờ tăng ca (OT)<input type="number" min="0" step="0.25" disabled={isLocked} value={f.overtime_hours} onWheel={e=>e.currentTarget.blur()} onChange={e=>set('overtime_hours',e.target.value)}/></label>
          <label>Tiền tăng ca (OT)<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.overtime_pay} onChange={v=>set('overtime_pay',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thưởng<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.bonus} onChange={v=>set('bonus',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thu nhập khác<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.other_income} onChange={v=>set('other_income',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
      </section>

      <section className="pe-section">
        <div className="pe-section-head">
          <h4>Khấu trừ &amp; Tạm ứng</h4>
          <small>Chỉ khóa thủ công BH/TNCN khi bạn thay đổi giá trị · BH DN: {money(getEmployerInsuranceTotal(item))}</small>
        </div>
        <div className="pe-fields-grid">
          <label>BHXH<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.social_insurance_employee} onChange={v=>setDeduction('social_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHYT<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.health_insurance_employee} onChange={v=>setDeduction('health_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHTN<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.unemployment_insurance_employee} onChange={v=>setDeduction('unemployment_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thuế TNCN<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.personal_income_tax} onChange={v=>setDeduction('personal_income_tax',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Tạm ứng<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.advance_deduction} onChange={v=>setDeduction('advance_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Khấu trừ khác<MoneyInput suffix="₫" emptyValue={0} disabled={isLocked} value={f.other_deduction} onChange={v=>setDeduction('other_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
        {Number(item.late_penalty)>0&&<small style={{display:'block',marginTop:8,color:'var(--muted)'}}>Dữ liệu lịch sử trước đây: Phạt đi muộn {money(item.late_penalty)} (chỉ xem, đã bỏ khỏi công thức trừ lương).</small>}
      </section>
    </div>

    <div style={{border:needsReason?'1px solid #f59e0b':'1px solid var(--border)',background:needsReason?'#fffbeb':'transparent',borderRadius:10,padding:12,display:'grid',gap:8}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
        <strong style={{fontSize:13}}>Lý do điều chỉnh cho kế toán {needsReason?<span style={{color:'#b91c1c'}}>* Bắt buộc</span>:<span style={{color:'var(--muted)',fontWeight:400}}>(khi sửa số tiền / ngày công)</span>}</strong>
        {needsReason&&<small style={{color:'#92400e'}}>Đang sửa {modifiedAdjustments.length} mục</small>}
      </div>
      {needsReason&&<div style={{display:'flex',flexWrap:'wrap',gap:6}}>
        {modifiedAdjustments.map(m=><span key={m.field} className="badge warning" style={{fontSize:11.5}}>
          {m.label}: {formatAdjustmentValue(m.field,m.oldValue)} → {formatAdjustmentValue(m.field,m.newValue)}
        </span>)}
      </div>}
      <textarea
        ref={reasonRef}
        rows="2"
        disabled={isLocked}
        maxLength={500}
        value={reason}
        onChange={e=>{setReason(e.target.value);if(error)setError('');}}
        placeholder={needsReason?'VD: Thưởng KPI tháng 12 theo QĐ số 18 / Điều chỉnh bù công phép...':'Nhập lý do điều chỉnh nếu có thay đổi số liệu (tối thiểu 5 ký tự)...'}
      />
      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',fontSize:12}}>
        <label style={{display:'inline-flex',alignItems:'center',gap:6,cursor:isLocked?'not-allowed':'pointer',color:'var(--primary)'}}>
          <Paperclip size={13}/>
          <span>{proof?`Đã đính kèm: ${proof.fileName}`:'Đính kèm minh chứng (tùy chọn · ảnh/PDF ≤ 1,5MB)'}</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            disabled={isLocked}
            style={{display:'none'}}
            onChange={async ev=>{
              const file=ev.target.files?.[0];
              ev.target.value='';
              if(!file)return;
              try{
                const loaded=await readProofFileAsDataUrl(file);
                setProof(loaded);
                setError('');
              }catch(err){setError(err.message||'Không đọc được tệp minh chứng.');}
            }}
          />
        </label>
        {proof&&<button type="button" className="btn ghost small" onClick={()=>setProof(null)}>Bỏ tệp</button>}
      </div>
    </div>

    <label className="pe-note-field"><span>Ghi chú kỳ lương</span><textarea rows="2" disabled={isLocked} value={f.note} onChange={e=>set('note',e.target.value)} placeholder="Ghi chú kỳ lương (không thay thế lý do điều chỉnh)..."/></label>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="modal-actions payroll-drawer-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Đóng</button>
      {!isLocked&&<button type="submit" className="btn primary" disabled={busy}><Save size={15}/> {busy?'Đang lưu...':'Lưu & tính lại'}</button>}
    </div>
  </form>;
}

function WorkDaysReasonForm({item,nextDays,onSubmit,onCancel}){
  const [days,setDays]=useState(nextDays);
  const [reason,setReason]=useState('');
  const [proof,setProof]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const std=Math.max(1,Number(item.standard_work_days)||26);

  const submit=async e=>{
    e.preventDefault();
    const numDays=Number(days);
    if(!isValidNumber(numDays,{min:0,max:std*2})||Math.abs(numDays*100-Math.round(numDays*100))>1e-6){
      setError('Ngày công tối đa 2 chữ số thập phân và không vượt quá 2 lần công chuẩn.');
      return;
    }
    if(Math.abs(numDays-(Number(item.actual_work_days)||0))<=1e-6){
      onCancel();
      return;
    }
    const trimmed=reason.trim();
    if(trimmed.length<MIN_ADJUSTMENT_REASON_LENGTH){
      setError(`Vui lòng nhập lý do điều chỉnh ngày công (tối thiểu ${MIN_ADJUSTMENT_REASON_LENGTH} ký tự).`);
      return;
    }
    setError('');
    setBusy(true);
    try{
      await onSubmit({
        actual_work_days:numDays,
        reason:trimmed,
        ...(proof?{proof_data_url:proof.dataUrl,proof_file_name:proof.fileName}:{})
      });
    }finally{setBusy(false);}
  };

  return <form className="form-stack modal-form" noValidate onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div style={{fontSize:13,background:'var(--bg-subtle,#f8fafc)',padding:'10px 12px',borderRadius:8,border:'1px solid var(--border)'}}>
      <div><strong>{resolveEmployeeName(item)||`NV #${item.employee_id}`}</strong> ({resolveEmployeeCode(item)||`#${item.employee_id}`})</div>
      <div style={{marginTop:4,color:'var(--muted)'}}>Ngày công cũ: <strong>{item.actual_work_days??0}</strong> → Ngày công mới: <strong>{days}</strong> / {std}</div>
    </div>
    <label>
      Ngày công thực tế
      <input type="number" min="0" max={std*2} step="0.01" value={days} onWheel={ev=>ev.currentTarget.blur()} onChange={e=>{setDays(e.target.value);if(error)setError('');}}/>
    </label>
    <label>
      Lý do điều chỉnh cho kế toán (bắt buộc, ≥ 5 ký tự)
      <textarea
        rows="3"
        autoFocus
        required
        minLength={MIN_ADJUSTMENT_REASON_LENGTH}
        maxLength={500}
        value={reason}
        onChange={e=>{setReason(e.target.value);if(error)setError('');}}
        placeholder="VD: Bổ sung công đi công tác / duyệt đơn quên chấm công..."
      />
    </label>
    <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',fontSize:12}}>
      <label style={{display:'inline-flex',alignItems:'center',gap:6,cursor:'pointer',color:'var(--primary)'}}>
        <Paperclip size={13}/>
        <span>{proof?`Đã đính kèm: ${proof.fileName}`:'Đính kèm minh chứng (tùy chọn · ảnh/PDF ≤ 1,5MB)'}</span>
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          style={{display:'none'}}
          onChange={async ev=>{
            const file=ev.target.files?.[0];
            ev.target.value='';
            if(!file)return;
            try{setProof(await readProofFileAsDataUrl(file));setError('');}catch(err){setError(err.message||'Lỗi đọc tệp.');}
          }}
        />
      </label>
      {proof&&<button type="button" className="btn ghost small" onClick={()=>setProof(null)}>Bỏ tệp</button>}
    </div>
    <div className="modal-actions">
      <button type="button" className="btn ghost" disabled={busy} onClick={onCancel}>Hủy</button>
      <button type="submit" className="btn primary" disabled={busy}><Save size={15}/> {busy?'Đang lưu...':'Xác nhận & lưu'}</button>
    </div>
  </form>;
}

const UNLOCK_TARGET_OPTIONS={
  calculated:{
    title:'Mở lại Bảng lương (về Đã tính lương)',
    desc:'Giữ khóa Bảng công · chỉ mở Bảng lương để chỉnh thưởng/khấu trừ hoặc duyệt lại.',
    attBadge:'Bảng công: Giữ khóa'
  },
  attendance_locked:{
    title:'Mở lại Bảng lương để tính lại (về Đã chốt công)',
    desc:'Giữ khóa Bảng công · mở Bảng lương để đồng bộ nhân sự hoặc tính lại công thức.',
    attBadge:'Bảng công: Giữ khóa'
  },
  draft:{
    title:'Mở lại cả Bảng công & Bảng lương (về Nháp · Chưa chốt công)',
    desc:'Cho phép sửa chấm công tháng, duyệt đơn OT và duyệt giải trình công.',
    attBadge:'Bảng công: Mở lại'
  }
};
const UNLOCK_TARGETS_FALLBACK={
  attendance_locked:['draft'],
  calculated:['attendance_locked','draft'],
  approved:['calculated','attendance_locked','draft'],
  paid:['calculated','attendance_locked','draft'],
  closed:['calculated','attendance_locked','draft']
};

function UnlockPeriodForm({currentStatus,allowedTargets,onSubmit,onCancel}){
  const [reason,setReason]=useState('');
  const targets=allowedTargets?.length?allowedTargets:(UNLOCK_TARGETS_FALLBACK[currentStatus]||['draft']);
  const [targetStatus,setTargetStatus]=useState(targets[0]);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);

  const submit=async e=>{
    e.preventDefault();
    const trimmed=reason.trim();
    if(trimmed.length<5){
      setError('Vui lòng nhập lý do mở khóa ít nhất 5 ký tự để lưu vết kiểm toán.');
      return;
    }
    setError('');
    setBusy(true);
    try{
      await onSubmit({reason:trimmed,target_status:targetStatus});
    }catch(err){
      setError(err.message||'Không thể mở khóa kỳ lương.');
    }finally{
      setBusy(false);
    }
  };

  return <form className="form-stack modal-form" noValidate onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="payroll-policy-note" style={{margin:0}}>
      <Unlock/>
      <span>Mọi thao tác mở khóa kỳ lương đều được ghi nhận vĩnh viễn trong <strong>Nhật ký thay đổi</strong> kèm người thực hiện, thời điểm và lý do.</span>
    </div>
    <fieldset className="unlock-option-cards">
      <legend>Chọn phạm vi mở khóa</legend>
      {targets.map(t=>{
        const meta=UNLOCK_TARGET_OPTIONS[t]||{title:t,desc:'',attBadge:''};
        const active=targetStatus===t;
        const opensAtt=t==='draft';
        return <label key={t} className={`unlock-option-card ${active?'is-selected':''}`}>
          <input type="radio" name="unlock_target_status" value={t} checked={active} onChange={()=>setTargetStatus(t)}/>
          <span className="unlock-option-copy">
            <span className="unlock-option-head">
              <strong>{meta.title}</strong>
              <span className={`unlock-option-tag ${opensAtt?'is-open':'is-locked'}`}>{meta.attBadge}</span>
            </span>
            <small>{meta.desc}</small>
          </span>
        </label>;
      })}
      <small className="unlock-option-foot">Các mốc duyệt, chi trả và đóng kỳ sau trạng thái được chọn sẽ bị xóa và ghi vào nhật ký.</small>
    </fieldset>
    <label>
      Lý do mở khóa (bắt buộc, tối thiểu 5 ký tự)
      <textarea
        rows="3"
        required
        minLength={5}
        maxLength={1000}
        value={reason}
        onChange={e=>{setReason(e.target.value);if(error)setError('')}}
        placeholder="VD: Bổ sung đơn tăng ca đã duyệt muộn cho phòng kỹ thuật..."
      />
    </label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button>
      <button type="submit" className="btn primary" disabled={busy}><Unlock size={15}/> {busy?'Đang mở khóa...':'Xác nhận mở khóa'}</button>
    </div>
  </form>;
}

function AuditLogPanel({state,onReload}){
  if(state.loading)return <Loading label="Đang tải nhật ký thay đổi..."/>;
  if(state.error)return <div style={{padding:'16px 0',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:10}}>
    <Empty title="Không thể tải nhật ký thay đổi" detail={state.error}/>
    <button type="button" className="btn ghost small" onClick={onReload}><RefreshCw size={14}/> Thử tải lại</button>
  </div>;
  if(!state.items.length)return <Empty title="Chưa có lịch sử thay đổi" detail="Các thao tác tạo kỳ, chốt công, chỉnh sửa dòng lương, duyệt hoặc mở khóa sẽ hiển thị tại đây."/>;

  return <div className="table-wrap" style={{maxHeight:'62vh',overflowY:'auto'}}>
    <table>
      <thead>
        <tr>
          <th>Thời gian</th>
          <th>Người thực hiện</th>
          <th>Hành động</th>
          <th>Lý do / Mô tả</th>
          <th>Thay đổi (Cũ → Mới)</th>
        </tr>
      </thead>
      <tbody>
        {state.items.map((log,idx)=>{
          const actor=log.actor_name||log.username||log.user_name||log.actor||(log.user_id?`User #${log.user_id}`:'Hệ thống');
          const reason=log.reason||log.new_values?.reason||log.description||'—';
          const entries=Array.isArray(log.new_values?.adjustment_entries)?log.new_values.adjustment_entries:[];
          const diffText=summarizeAuditDiff(log.old_values,log.new_values);
          return <tr key={log.id||log._id||idx}>
            <td style={{whiteSpace:'nowrap'}}>{fmtDateTime(log.created_at)}</td>
            <td><strong>{actor}</strong></td>
            <td><span className="badge neutral">{AUDIT_ACTION_LABELS[log.action]||log.action||'—'}</span></td>
            <td>
              <div>{reason}</div>
              {entries.some(e=>e.has_proof||e.proof_file_name)&&<small style={{color:'var(--primary)',display:'inline-flex',alignItems:'center',gap:4,marginTop:2}}><Paperclip size={11}/> Có minh chứng đính kèm</small>}
            </td>
            <td style={{fontSize:12,color:'var(--muted)',maxWidth:320}}>{diffText}</td>
          </tr>;
        })}
      </tbody>
    </table>
  </div>;
}

function summarizeAuditDiff(oldVal,newVal){
  if(!oldVal&&!newVal)return '—';
  const o=oldVal&&typeof oldVal==='object'?oldVal:{};
  const n=newVal&&typeof newVal==='object'?newVal:{};
  const trackedKeys=[
    ['status','Trạng thái'],
    ['actual_work_days','Ngày công'],
    ['overtime_hours','Giờ OT'],
    ['overtime_pay','Tiền OT'],
    ['bonus','Thưởng'],
    ['advance_deduction','Tạm ứng'],
    ['late_penalty','Phạt đi muộn (lịch sử)'],
    ['other_deduction','Khấu trừ khác'],
    ['gross_salary','Gross'],
    ['total_deduction','Tổng khấu trừ'],
    ['net_salary','Thực lãnh'],
    ['manual_deductions','Chỉnh tay']
  ];
  const parts=[];
  for(const [key,label] of trackedKeys){
    const hasO=Object.prototype.hasOwnProperty.call(o,key);
    const hasN=Object.prototype.hasOwnProperty.call(n,key);
    if(!hasO&&!hasN)continue;
    if(String(o[key])===String(n[key]))continue;
    const fmtVal=v=>{
      if(v===null||v===undefined||v==='')return '—';
      if(key==='status')return PERIOD_STATUS_META[v]?.label||String(v);
      if(key==='manual_deductions')return v?'Có':'Không';
      if(['overtime_pay','bonus','advance_deduction','late_penalty','other_deduction','gross_salary','total_deduction','net_salary'].includes(key))return money(v);
      return String(v);
    };
    parts.push(`${label}: ${fmtVal(o[key])} → ${fmtVal(n[key])}`);
  }
  if(parts.length)return parts.slice(0,4).join(' · ');
  const fallbackKeys=[...new Set([...Object.keys(o),...Object.keys(n)])].filter(k=>!['reason','updated_at','created_at','_id'].includes(k));
  const generic=fallbackKeys.filter(k=>String(o[k])!==String(n[k])).slice(0,3).map(k=>`${k}: ${o[k]??'—'} → ${n[k]??'—'}`);
  return generic.length?generic.join(' · '):'Đã ghi nhận';
}

function PayrollStat({label,value,icon:Icon,tone='default',statusTag=null,tip='',delta=null}){
  return <div className={`card payroll-stat payroll-stat-${tone}`}>
    <span><Icon/></span>
    <div className="payroll-stat-body">
      <div className="payroll-stat-top">
        <small>{label}</small>
        {tip&&<span className="kpi-tip" title={tip} aria-label={tip} tabIndex={0}>ⓘ</span>}
        {statusTag&&<span className={`kpi-status-tag tone-${statusTag.tone}`}>{statusTag.label}</span>}
      </div>
      <strong>{value}</strong>
      {delta&&<span className={`kpi-delta dir-${delta.dir}`}>{delta.text}</span>}
    </div>
  </div>;
}

function PeriodForm({initialSettings,done,onCancel}){
  const now=new Date();
  const initMonth=now.getMonth()+1;
  const initYear=now.getFullYear();
  const configuredDefaultStd=Number(initialSettings?.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS;
  const [f,setF]=useState({month:initMonth,year:initYear,name:'',salary_code:'',standard_work_days:configuredDefaultStd,status:'draft',note:''});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const calendarDays=computeCalendarStandardWorkDays(f.month,f.year);
  const changeMonthYear=(nextMonth,nextYear)=>{
    setF(prev=>({
      ...prev,
      month:nextMonth,
      year:nextYear
    }));
  };
  const submit=async e=>{
    e.preventDefault();setError('');
    if(!isValidNumber(f.month,{min:1,max:12,integer:true})){setError('Tháng kỳ lương phải là số nguyên từ 1 đến 12.');return}
    if(!isValidNumber(f.year,{min:2000,max:2200,integer:true})){setError('Năm kỳ lương phải là số nguyên từ 2000 đến 2200.');return}
    if(!isValidNumber(f.standard_work_days,{min:1,max:31})||Number(f.standard_work_days)*2%1!==0){setError('Công chuẩn phải từ 1 đến 31 ngày và theo bước 0,5.');return}
    setBusy(true);try{const r=await api('/payroll/periods',{method:'POST',body:JSON.stringify({...f,settings_snapshot:initialSettings})});done(r.id)}catch(e){setError(e.message)}finally{setBusy(false)}
  };
  return <form className="form-stack modal-form" noValidate onSubmit={submit}>{error&&<div className="form-error">{error}</div>}<div className="two-col"><label>Tháng<input type="number" min="1" max="12" step="1" required value={f.month} onChange={e=>changeMonthYear(e.target.value,f.year)}/></label><label>Năm<input type="number" min="2000" max="2200" step="1" required value={f.year} onChange={e=>changeMonthYear(f.month,e.target.value)}/></label></div><label>Tên kỳ lương<input maxLength="120" value={f.name} onChange={e=>setF({...f,name:e.target.value})} placeholder={`Bảng lương ${f.month}/${f.year}`}/></label><div className="two-col"><label>Mã kỳ lương<input maxLength="40" value={f.salary_code} onChange={e=>setF({...f,salary_code:e.target.value})}/></label><label>Công chuẩn (mặc định cấu hình: {configuredDefaultStd} ngày)<input type="number" min="1" max="31" step="0.5" required value={f.standard_work_days} onChange={e=>setF({...f,standard_work_days:e.target.value})}/></label></div>{Math.abs(Number(f.standard_work_days)-calendarDays)>1e-6&&<div className="payroll-policy-note" style={{background:'#fffbeb',borderColor:'#fde68a',color:'#92400e',margin:0}}><TriangleAlert size={15}/><span>Công lịch tháng {String(f.month).padStart(2,'0')}/{f.year} (T2–T6 + ½ T7) là <strong>{calendarDays} ngày</strong>, khác với công chuẩn đang chọn (<strong>{f.standard_work_days} ngày</strong>).</span></div>}<label>Ghi chú<textarea rows="3" maxLength="2000" value={f.note} onChange={e=>setF({...f,note:e.target.value})}/></label><div className="modal-actions"><button type="button" className="btn" onClick={onCancel} disabled={busy}>Hủy</button><button className="btn primary" disabled={busy}><Plus/> {busy?'Đang tạo...':'Tạo & nạp nhân sự'}</button></div></form>;
}

function SettingsForm({initial,periodVersion,versions,canEdit,done,onCancel}){
  const [f,setF]=useState(()=>normalizeSettings(initial));
  useEffect(()=>{setF(normalizeSettings(initial))},[initial]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const set=(k,v)=>setF(x=>({...x,[k]:v}));

  const handleRegionChange=rawVal=>{
    const regionNum=Number(rawVal)||1;
    const match=REGION_OPTIONS.find(r=>r.value===regionNum)||REGION_OPTIONS[0];
    setF(x=>({
      ...x,
      region:regionNum,
      si_floor:match.minWage,
      si_bhtn_cap:match.minWage*20
    }));
  };

  const save=async e=>{
    e.preventDefault();
    setBusy(true);
    setError('');
    try{
      const payload={
        ...f,
        standard_work_days:Number(f.standard_work_days)||DEFAULT_STANDARD_WORK_DAYS,
        region:Number(f.region)||1,
        si_floor:Number(f.si_floor)||REGION_OPTIONS.find(r=>r.value===(Number(f.region)||1))?.minWage||5310000,
        si_bhxh_bhyt_cap:Number(f.si_bhxh_bhyt_cap)||46800000,
        si_bhtn_cap:Number(f.si_bhtn_cap)||106200000,
        bhxh_employee_rate:Number(f.bhxh_employee_rate),
        bhyt_employee_rate:Number(f.bhyt_employee_rate),
        bhtn_employee_rate:Number(f.bhtn_employee_rate),
        personal_deduction:Number(f.personal_deduction),
        dependent_deduction:Number(f.dependent_deduction),
        prorate_allowances:Boolean(f.prorate_allowances),
        ot_tax_exempt_mode:f.ot_tax_exempt_mode||'full_2026',
        probation_pit_rate:Number(f.probation_pit_rate??10),
        pit_brackets:(f.pit_brackets||[]).map((b,idx)=>({
          up_to:idx===(f.pit_brackets.length-1)||b.up_to===''||b.up_to===null?null:Number(b.up_to),
          rate:Number(b.rate)
        }))
      };
      await api('/payroll/settings',{method:'PUT',body:JSON.stringify(payload)});
      done();
    }catch(e){
      setError(e.message);
    }finally{
      setBusy(false);
    }
  };

  const historyList=Array.isArray(versions)&&versions.length
    ?versions
    :[f];

  return <form className="form-stack payroll-settings-form" onSubmit={save}>
    {error&&<div className="form-error">{error}</div>}
    <div className="payroll-settings-note">
      <Settings2/>
      <span>
        Tham số được xác định theo ngày hiệu lực và phiên bản. Kỳ lương mới nhận snapshot cấu hình tại thời điểm tạo; kỳ cũ tiếp tục dùng snapshot đã lưu
        {periodVersion?<> (kỳ đang mở: <strong>{periodVersion}</strong>)</>:null}.
      </span>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Thông tin phiên bản &amp; Vùng lương tối thiểu (NĐ 293/2025)</h4>
      <div className="three-col">
        <label>Phiên bản<input required value={f.version} disabled={!canEdit} onChange={e=>set('version',e.target.value)}/></label>
        <label>Ngày hiệu lực<input required type="date" value={f.effective_from} disabled={!canEdit} onChange={e=>set('effective_from',e.target.value)}/></label>
        <label>Công chuẩn / tháng (ngày)<input type="number" min="1" max="31" step="0.5" required value={f.standard_work_days} disabled={!canEdit} onChange={e=>set('standard_work_days',e.target.value)}/></label>
      </div>
      <div style={{marginTop:10}}>
        <label>Vùng lương tối thiểu
          <select value={Number(f.region)||1} disabled={!canEdit} onChange={e=>handleRegionChange(e.target.value)}>
            {REGION_OPTIONS.map(opt=><option key={opt.value} value={opt.value}>{opt.label}</option>)}
          </select>
        </label>
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Tỷ lệ, Trần đóng BH &amp; Giảm trừ gia cảnh</h4>
      <div className="three-col">
        <label>BHXH NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhxh_employee_rate} disabled={!canEdit} onChange={e=>set('bhxh_employee_rate',e.target.value)}/></label>
        <label>BHYT NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhyt_employee_rate} disabled={!canEdit} onChange={e=>set('bhyt_employee_rate',e.target.value)}/></label>
        <label>BHTN NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhtn_employee_rate} disabled={!canEdit} onChange={e=>set('bhtn_employee_rate',e.target.value)}/></label>
      </div>
      <div className="two-col">
        <label>
          Trần BHXH / BHYT (₫)
          <MoneyInput suffix="₫" emptyValue={0} value={f.si_bhxh_bhyt_cap} disabled={!canEdit} onChange={v=>set('si_bhxh_bhyt_cap',v)} onNegative={()=>setError('Không cho phép số âm.')}/>
          <small style={{color:'var(--muted)',fontSize:11.5}}>46.800.000 ₫ (H1/2026) · 50.600.000 ₫ từ 01/07/2026</small>
        </label>
        <label>
          Trần BHTN (₫ · 20 × LTT vùng)
          <MoneyInput suffix="₫" emptyValue={0} value={f.si_bhtn_cap} disabled={!canEdit} onChange={v=>set('si_bhtn_cap',v)} onNegative={()=>setError('Không cho phép số âm.')}/>
          <small style={{color:'var(--muted)',fontSize:11.5}}>Sàn đóng BHXH vùng hiện chọn: {money(f.si_floor)}</small>
        </label>
      </div>
      <div className="two-col">
        <label>Giảm trừ bản thân (₫)<MoneyInput suffix="₫" emptyValue={0} value={f.personal_deduction} disabled={!canEdit} onChange={v=>set('personal_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        <label>Giảm trừ / người phụ thuộc (₫)<MoneyInput suffix="₫" emptyValue={0} value={f.dependent_deduction} disabled={!canEdit} onChange={v=>set('dependent_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Chính sách Phụ cấp, OT &amp; Thử việc</h4>
      <div className="two-col">
        <label>
          Miễn thuế TNCN tiền OT / làm đêm
          <select value={f.ot_tax_exempt_mode||'full_2026'} disabled={!canEdit} onChange={e=>set('ot_tax_exempt_mode',e.target.value)}>
            {OT_EXEMPT_MODES.map(m=><option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </label>
        <label>
          Thuế suất thử việc / HĐ &lt; 3 tháng (%)
          <input type="number" min="0" max="50" step="0.5" value={f.probation_pit_rate} disabled={!canEdit} onChange={e=>set('probation_pit_rate',e.target.value)}/>
          <small style={{color:'var(--muted)',fontSize:11.5}}>Mặc định 10% khi thu nhập ≥ 2.000.000 ₫ (không có Cam kết 08)</small>
        </label>
      </div>
      <label style={{display:'flex',flexDirection:'row',alignItems:'center',gap:8,cursor:canEdit?'pointer':'default',marginTop:4}}>
        <input type="checkbox" style={{width:16,height:16,minHeight:16}} checked={Boolean(f.prorate_allowances)} disabled={!canEdit} onChange={e=>set('prorate_allowances',e.target.checked)}/>
        <span>Tính tỷ lệ phụ cấp theo ngày công thực tế (<code>prorate_allowances</code> · ngày công = 0 → phụ cấp = 0 ₫)</span>
      </label>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Biểu thuế TNCN lũy tiến (5 bậc — Luật 109/2025)</h4>
      <div className="pit-brackets">
        {(f.pit_brackets||[]).map((b,i)=><div key={i} className="pit-bracket-row">
          <span className="pit-tier">Bậc {i+1}</span>
          <label>Đến (₫/tháng)<MoneyInput suffix="₫" emptyValue="" disabled={!canEdit||i===f.pit_brackets.length-1} placeholder={i===f.pit_brackets.length-1?'Không giới hạn':''} value={b.up_to??''} onChange={val=>setF(x=>({...x,pit_brackets:x.pit_brackets.map((v,j)=>j===i?{...v,up_to:val}:v)}))}/></label>
          <label>Thuế suất (%)<input type="number" min="0" step="1" value={b.rate} disabled={!canEdit} onChange={e=>setF(x=>({...x,pit_brackets:x.pit_brackets.map((v,j)=>j===i?{...v,rate:e.target.value}:v)}))}/></label>
        </div>)}
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Lịch sử phiên bản cấu hình ({historyList.length})</h4>
      <div className="table-wrap ps-history-wrap">
        <table>
          <thead>
            <tr>
              <th>Phiên bản</th>
              <th>Hiệu lực</th>
              <th>Vùng</th>
              <th>Trần BHXH/BHYT</th>
              <th>Trần BHTN</th>
              <th>BH NLĐ</th>
              <th>Bản thân / NPT</th>
            </tr>
          </thead>
          <tbody>{historyList.map((item,index)=><tr key={`${item.version||'v'}-${item.saved_at||item.updated_at||index}`}>
            <td><strong>{item.version||'Chưa gán'}</strong></td>
            <td>{fmtDate(item.effective_from||item.saved_at)}</td>
            <td>Vùng {item.region||1}</td>
            <td>{money(item.si_bhxh_bhyt_cap??LEGAL_DEFAULTS_2026.si_bhxh_bhyt_cap)}</td>
            <td>{money(item.si_bhtn_cap??LEGAL_DEFAULTS_2026.si_bhtn_cap)}</td>
            <td>{item.bhxh_employee_rate??8}% / {item.bhyt_employee_rate??1.5}% / {item.bhtn_employee_rate??1}%</td>
            <td>{money(item.personal_deduction??LEGAL_DEFAULTS_2026.personal_deduction)} · {money(item.dependent_deduction??LEGAL_DEFAULTS_2026.dependent_deduction)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </div>

    {!canEdit&&<div className="payroll-settings-note">Chỉ Super Admin được tạo hoặc thay đổi phiên bản cấu hình pháp lý.</div>}
    <div className="modal-actions"><button type="button" className="btn ghost" onClick={onCancel}>Đóng</button>{canEdit&&<button className="btn primary" disabled={busy}><Save/> {busy?'Đang lưu...':'Lưu phiên bản mới'}</button>}</div>
  </form>;
}

function extractSettingsVersions(activeSettings,detail){
  if(Array.isArray(activeSettings?.settings_versions)&&activeSettings.settings_versions.length)return activeSettings.settings_versions;
  if(Array.isArray(detail?.settings?.settings_versions)&&detail.settings.settings_versions.length)return detail.settings.settings_versions;
  if(Array.isArray(detail?.settings_versions)&&detail.settings_versions.length)return detail.settings_versions;
  if(Array.isArray(detail?.settings_history)&&detail.settings_history.length)return detail.settings_history;
  return [];
}

function periodKey(p){return String(p.manage_id||p.id||p._id||'')}
function formatPeriodName(p){
  if(p?.salary_name&&String(p.salary_name).trim().length>=3)return String(p.salary_name).trim();
  if(p?.salary_month&&p?.salary_year)return `Bảng lương ${String(p.salary_month).padStart(2,'0')}/${p.salary_year}`;
  return 'Bảng lương';
}
function formatPeriodCode(p){
  const raw=String(p?.salary_code||'').trim();
  if(raw&&!/^\d{1,3}$/.test(raw)&&raw.length>=3)return raw;
  if(p?.salary_year&&p?.salary_month)return `TH79-${p.salary_year}-${String(p.salary_month).padStart(2,'0')}`;
  return raw||'Kỳ lương';
}
function dateInput(v){if(!v)return '';const d=new Date(v);return Number.isNaN(d.getTime())?'':d.toISOString().slice(0,10)}
function normalizeSettings(settings){
  const s=settings&&typeof settings==='object'?settings:{};
  const region=Number(s.region)||LEGAL_DEFAULTS_2026.region;
  const regionMin=REGION_OPTIONS.find(r=>r.value===region)?.minWage||LEGAL_DEFAULTS_2026.si_floor;
  const brackets=Array.isArray(s.pit_brackets)&&s.pit_brackets.length?s.pit_brackets:LEGAL_DEFAULTS_2026.pit_brackets.map(bracket=>({...bracket}));
  return {
    ...LEGAL_DEFAULTS_2026,
    ...s,
    standard_work_days:s.standard_work_days??LEGAL_DEFAULTS_2026.standard_work_days,
    region,
    si_floor:s.si_floor??regionMin,
    si_bhxh_bhyt_cap:s.si_bhxh_bhyt_cap??LEGAL_DEFAULTS_2026.si_bhxh_bhyt_cap,
    si_bhtn_cap:s.si_bhtn_cap??regionMin*20,
    bhxh_employee_rate:s.bhxh_employee_rate??LEGAL_DEFAULTS_2026.bhxh_employee_rate,
    bhyt_employee_rate:s.bhyt_employee_rate??LEGAL_DEFAULTS_2026.bhyt_employee_rate,
    bhtn_employee_rate:s.bhtn_employee_rate??LEGAL_DEFAULTS_2026.bhtn_employee_rate,
    personal_deduction:s.personal_deduction??LEGAL_DEFAULTS_2026.personal_deduction,
    dependent_deduction:s.dependent_deduction??LEGAL_DEFAULTS_2026.dependent_deduction,
    prorate_allowances:s.prorate_allowances!==undefined?Boolean(s.prorate_allowances):LEGAL_DEFAULTS_2026.prorate_allowances,
    ot_tax_exempt_mode:s.ot_tax_exempt_mode||LEGAL_DEFAULTS_2026.ot_tax_exempt_mode,
    probation_pit_rate:s.probation_pit_rate??LEGAL_DEFAULTS_2026.probation_pit_rate,
    effective_from:dateInput(s.effective_from)||LEGAL_DEFAULTS_2026.effective_from,
    version:s.version||LEGAL_DEFAULTS_2026.version,
    pit_brackets:brackets
  };
}

function employeeAge(value){
  if(!value)return null;
  const birthDate=new Date(value);
  if(Number.isNaN(birthDate.getTime()))return null;
  const today=new Date();
  let age=today.getFullYear()-birthDate.getFullYear();
  if(today.getMonth()<birthDate.getMonth()||(today.getMonth()===birthDate.getMonth()&&today.getDate()<birthDate.getDate()))age--;
  return age>=0?age:null;
}
