import {useEffect,useMemo,useState} from 'react';
import {
  Calculator,CalendarDays,CheckCircle2,Eye,History,Info,Lock,Plus,RefreshCw,
  RotateCcw,Save,Search,Settings2,ShieldCheck,TriangleAlert,Unlock,UsersRound,WalletCards
} from 'lucide-react';
import {api} from '../lib/api';
import {Loading,PageHeader,Modal,Empty,Toast} from '../components/ui';
import PayslipModal from '../components/PayslipModal';
import {fmtDate,money} from '../lib/format';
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

const LOCKED_STATUSES=['approved','paid','closed'];
const UNLOCKABLE_STATUSES=['attendance_locked','calculated','approved','paid','closed'];

const LEGAL_DEFAULTS_2026={
  effective_year:2026,
  effective_from:'2026-01-01',
  version:'LEGAL-2026-v1',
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
  'late_penalty',
  'other_deduction'
];

const DEDUCTION_LABELS={
  social_insurance_employee:'BHXH',
  health_insurance_employee:'BHYT',
  unemployment_insurance_employee:'BHTN',
  personal_income_tax:'Thuế TNCN',
  advance_deduction:'Tạm ứng',
  late_penalty:'Phạt đi muộn',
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
  const [payslip,setPayslip]=useState(null);
  const [editItem,setEditItem]=useState(null);
  const [busy,setBusy]=useState(false);
  const [toast,setToast]=useState(null);
  const [query,setQuery]=useState('');
  const [modeFilter,setModeFilter]=useState('all');

  const notify=(message,tone='success')=>setToast({message,tone,key:Date.now()});
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),3800);return()=>clearTimeout(t)},[toast]);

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

  const filteredItems=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return items.filter(item=>{
      const e=item.employee||{};
      const isManual=Boolean(item.manual_deductions)||manualDeductionFields(item).length>0;
      if(modeFilter==='manual'&&!isManual)return false;
      if(modeFilter==='auto'&&isManual)return false;
      if(!q)return true;
      return `${e.full_name||''} ${e.employee_code||''} ${e.position_name||''} ${e.department_name||''} ${e.branch_name||''}`.toLowerCase().includes(q);
    });
  },[items,query,modeFilter]);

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

  if(!summary)return <Loading/>;
  const activeSettings=detail?.settings||globalSettings||LEGAL_DEFAULTS_2026;
  const periodSnapshotRaw=period?.settings_snapshot||period?.payroll_settings_snapshot||detail?.settings_snapshot||activeSettings;
  const settingsSnapshot=normalizeSettings(periodSnapshotRaw);
  const periodVersionLabel=period?.settings_snapshot?.version||period?.payroll_settings_snapshot?.version||settingsSnapshot.version||activeSettings?.version||LEGAL_DEFAULTS_2026.version;
  const settingVersions=extractSettingsVersions(activeSettings,detail);

  return <>
    {toast&&<Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={()=>setToast(null)}/>}
    <PageHeader title="Bảng lương & phiếu lương" subtitle="Tự động lấy nhân sự và cấu hình lương, kế toán nhập ngày công rồi hệ thống tính gross, khấu trừ và thực lãnh." actions={<>
      {(has('payroll.view')||canManage)&&<button className="btn ghost" onClick={()=>{loadSettings();setOpenSettings(true)}}><Settings2/> Mặc định pháp lý 2026</button>}
      {canManage&&<button className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus/> Tạo kỳ lương</button>}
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
      <div style={{width:52,height:52,borderRadius:14,background:'#eff6ff',color:'#2563eb',display:'grid',placeItems:'center'}}><WalletCards size={24}/></div>
      <div>
        <h3 style={{margin:'0 0 6px',fontSize:17}}>Chưa có kỳ lương nào</h3>
        <p style={{margin:0,color:'var(--muted)',fontSize:13.5,maxWidth:460}}>Tạo kỳ lương đầu tiên để hệ thống tự động nạp danh sách nhân sự, đồng bộ công &amp; OT và tính toán bảng lương.</p>
      </div>
      {canManage&&<button type="button" className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus size={16}/> Tạo kỳ lương đầu tiên</button>}
    </section>}

    {activeId&&detailLoading&&!period&&<Loading label="Đang tải chi tiết kỳ lương..."/>}

    {activeId&&!detailLoading&&detailError&&!period&&<section className="card" style={{padding:'28px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
      <Empty title="Không thể tải chi tiết kỳ lương" detail={detailError}/>
      <button type="button" className="btn primary" onClick={()=>reloadDetail().catch(e=>setDetailError(e.message))}><RefreshCw size={15}/> Thử tải lại</button>
    </section>}

    {period&&<>
      <section className="payroll-summary-grid">
        <PayrollStat label="Nhân sự" value={items.length} icon={UsersRound} tone="info"/>
        <PayrollStat label={isDraft?'Tổng Gross (Tạm tính)':'Tổng Gross'} value={money(reconciliation.totalGross)} icon={WalletCards} tone="primary"/>
        <PayrollStat label="Khấu trừ" value={money(reconciliation.totalDeduction)} icon={Calculator} tone="warning"/>
        <PayrollStat label={isDraft?'Thực lãnh (Tạm tính)':'Thực lãnh'} value={money(reconciliation.totalNet)} icon={Save} tone="success"/>
      </section>

      {isDraft&&<div className="payroll-policy-note" role="status" style={{borderColor:'#fcd34d',background:'#fffbeb',color:'#92400e'}}>
        <TriangleAlert style={{color:'#d97706'}}/>
        <span>
          <strong>Tạm tính (Chưa chốt công):</strong> Bảng lương đang ở trạng thái nháp và chưa chính thức. Số liệu Gross / Thực lãnh chỉ mang tính tạm tính, chưa phát hành tới nhân viên cho đến khi hoàn tất chốt công và duyệt bảng lương.
        </span>
      </div>}

      {isLocked&&<div className="payroll-policy-note" role="status" style={{borderColor:'#cbd5e1',background:'#f8fafc',color:'#334155'}}>
        <Lock style={{color:'#475569'}}/>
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

      <section className="card payroll-workspace">
        <div className="card-head payroll-workspace-head">
          <div>
            <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
              <h3 style={{margin:0}}>{formatPeriodName(period)}</h3>
              <PeriodStatusBadge status={periodStatus}/>
            </div>
            <p>Công chuẩn {period.standard_work_days||26} ngày · ô ngày công tự lưu khi rời ô · mọi chỉnh sửa đều ghi nhật ký.</p>
          </div>
          <div className="payroll-tools">
            <span className="internal-data" title="Phiên bản cấu hình pháp lý áp dụng cho kỳ lương">{periodVersionLabel}</span>
            <button type="button" className="btn ghost small" onClick={openAuditModal}><History size={15}/> Nhật ký thay đổi</button>
            {canManage&&<button type="button" className="btn ghost small" disabled={busy||isLocked} onClick={syncEmployees}><UsersRound size={15}/> Đồng bộ nhân sự</button>}
            {canManage&&<button type="button" className="btn ghost small" disabled={busy||isLocked} onClick={syncAttendance}><CalendarDays size={15}/> Đồng bộ công &amp; OT</button>}
            {canManage&&items.length>0&&<button type="button" className="btn ghost small" disabled={busy||isLocked} onClick={recalculate}><RefreshCw size={15}/> Tính lại theo quy định</button>}
            {canManage&&periodStatus==='draft'&&<button type="button" className="btn primary small" disabled={busy} onClick={lockAttendance}><Lock size={15}/> Chốt công</button>}
            {canManage&&periodStatus==='attendance_locked'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('calculated')}><CheckCircle2 size={15}/> Xác nhận đã tính</button>}
            {canManage&&periodStatus==='calculated'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('approved')}><ShieldCheck size={15}/> Duyệt bảng lương</button>}
            {canManage&&periodStatus==='approved'&&<button type="button" className="btn primary small" disabled={busy} onClick={()=>transitionStatus('paid')}><WalletCards size={15}/> Đánh dấu đã chi</button>}
            {canManage&&canUnlock&&<button type="button" className="btn ghost small" disabled={busy} onClick={()=>setOpenUnlock(true)}><Unlock size={15}/> Mở khóa</button>}
          </div>
        </div>

        {!items.length?<div style={{padding:'36px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
          <div style={{width:52,height:52,borderRadius:14,background:'#eff6ff',color:'#2563eb',display:'grid',placeItems:'center'}}><Calculator size={24}/></div>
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
          <div className="payroll-filterbar">
            <label className="search-box"><Search/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tìm nhân viên theo tên, mã NV, chức vụ..."/></label>
            <div className="payroll-mode-tabs" role="tablist" aria-label="Chế độ khấu trừ">
              <button type="button" role="tab" aria-selected={modeFilter==='all'} className={`payroll-mode-tab ${modeFilter==='all'?'active':''}`} onClick={()=>setModeFilter('all')}>Tất cả ({items.length})</button>
              <button type="button" role="tab" aria-selected={modeFilter==='auto'} className={`payroll-mode-tab ${modeFilter==='auto'?'active':''}`} onClick={()=>setModeFilter('auto')}>Tự động</button>
              <button type="button" role="tab" aria-selected={modeFilter==='manual'} className={`payroll-mode-tab ${modeFilter==='manual'?'active':''}`} onClick={()=>setModeFilter('manual')}>Chỉnh tay</button>
            </div>
            <span className="payroll-filter-count">Hiển thị {filteredItems.length}/{items.length} nhân sự</span>
          </div>

          <div className="table-wrap payroll-table-wrap"><table className="payroll-detail-table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th className="num">Lương áp dụng</th>
                <th>Ngày công</th>
                <th className="num">{isDraft?'Thu nhập (Gross · Tạm tính)':'Thu nhập (Gross)'}</th>
                <th className="num">Khấu trừ</th>
                <th className="num">{isDraft?'Thực lãnh (Tạm tính)':'Thực lãnh'}</th>
                <th className="num actions-col">Thao tác</th>
              </tr>
            </thead>
            <tbody>{filteredItems.map(item=><PayrollRow
              key={item.manage_id||item.id}
              item={item}
              canEdit={canManage}
              isLocked={isLocked}
              busy={busy}
              canViewSensitive={canViewSensitive}
              localPatch={patch=>localPatch(item,patch)}
              save={patch=>saveItem(item,patch)}
              onUndo={()=>undoItem(item)}
              openPayslip={()=>openPayslip(item)}
              openEditor={()=>!isLocked&&setEditItem(item)}
            />)}</tbody>
          </table>{!filteredItems.length&&<Empty title="Không tìm thấy nhân viên phù hợp" detail="Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc."/>}</div>
        </>}
      </section>
    </>}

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

    <Modal open={Boolean(editItem)} onClose={()=>setEditItem(null)} title={`Chi tiết lương — ${editItem?.employee?.full_name||''}`} wide>
      {editItem&&<PayrollItemForm
        item={editItem}
        isLocked={isLocked}
        onCancel={()=>setEditItem(null)}
        done={async patch=>{const ok=await saveItem(editItem,patch);if(ok){setEditItem(null);notify('Đã cập nhật chi tiết lương.')}}}
      />}
    </Modal>

    <Modal open={openUnlock} onClose={()=>setOpenUnlock(false)} title={`Mở khóa kỳ lương — ${formatPeriodName(period)}`}>
      {openUnlock&&<UnlockPeriodForm
        currentStatus={periodStatus}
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

    <PayslipModal data={payslip} onClose={()=>setPayslip(null)} notify={notify}/>
  </>;
}

function PayrollRow({item,canEdit,isLocked,busy,canViewSensitive,localPatch,save,onUndo,openPayslip,openEditor}){
  const e=item.employee||{};
  const age=canViewSensitive?employeeAge(e.date_of_birth):null;
  const manualFields=manualDeductionFields(item);
  const isManual=Boolean(item.manual_deductions)||manualFields.length>0;
  const canMutate=canEdit&&!isLocked;
  const canUndo=canMutate&&Boolean(item.has_previous_snapshot||item.previous_snapshot);
  const num=(field,value)=>{if(!canMutate)return;localPatch({[field]:value});};
  const commit=(field,value)=>{if(!canMutate)return;save({[field]:Number(value)||0});};
  const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
  const displayNet=Math.max(0,Number(item.net_salary??rawNet)||0);
  const isClamped=rawNet<0;
  const positionText=e.position_name||item.position_name||'';
  const branchText=e.branch_name||item.branch_name||'';
  return <tr className={isManual?'manual-deduction-row':''}>
    <td className="payroll-person">
      <div className="payroll-person-top">
        <strong>{e.full_name||`NV #${item.employee_id}`}</strong>
        {isManual&&<span className="payroll-mode-badge manual">Chỉnh tay</span>}
      </div>
      <small>{e.employee_code||''}{positionText?` · ${positionText}`:''}{branchText?` · ${branchText}`:''}{age!==null?` · ${age}t`:''}</small>
    </td>
    <td className="money-cell applied"><strong>{money(item.applied_salary)}</strong></td>
    <td className="payroll-days-cell">
      {canEdit
        ?<div className="payroll-days-inline">
            <input
              className="payroll-number days"
              type="number"
              min="0"
              step="0.25"
              disabled={isLocked||busy}
              title={isLocked?'Kỳ lương đang khóa chỉnh sửa':'Nhập ngày công thực tế (bước 0,25), tự lưu khi rời ô'}
              value={item.actual_work_days??0}
              onChange={ev=>num('actual_work_days',ev.target.value)}
              onBlur={ev=>commit('actual_work_days',ev.target.value)}
            />
            <span>/ {item.standard_work_days||26}</span>
          </div>
        :<span>{item.actual_work_days??0} / {item.standard_work_days||26}</span>}
    </td>
    <td className="money-cell gross"><strong>{money(item.gross_salary)}</strong></td>
    <td className="money-cell"><strong>{money(item.total_deduction)}</strong></td>
    <td className="money-cell net">
      <strong>{money(displayNet)}</strong>
      {isClamped&&<small title="Khấu trừ vượt Gross, thực lãnh được giữ ở mức 0 ₫">Âm {money(Math.abs(rawNet))} → giữ 0 ₫</small>}
    </td>
    <td>
      <div className="row-actions">
        {canEdit&&<button type="button" className="icon-button small" disabled={isLocked||busy} title={isLocked?'Kỳ lương đang khóa':'Chỉnh chi tiết lương, khấu trừ, tạm ứng, phạt, OT, thưởng'} aria-label="Chỉnh chi tiết lương" onClick={openEditor}><Calculator/></button>}
        <button type="button" className="icon-button small" title="Xem phiếu lương & tải PDF" aria-label="Xem phiếu lương & tải PDF" onClick={openPayslip}><Eye/></button>
        {canUndo&&<button type="button" className="icon-button small" disabled={busy} title="Hoàn tác thay đổi gần nhất" aria-label="Hoàn tác" onClick={onUndo}><RotateCcw/></button>}
        {canMutate&&isManual&&<button type="button" className="icon-button small" disabled={busy} title="Khôi phục tính tự động" aria-label="Khôi phục tự động" onClick={()=>save({force_auto:true,manual_deductions:false})}><RefreshCw/></button>}
      </div>
    </td>
  </tr>;
}

function manualDeductionFields(item){
  const explicit=item.manual_deduction_fields||item.manually_edited_fields||item.manual_fields;
  if(Array.isArray(explicit))return explicit.filter(field=>DEDUCTION_FIELDS.includes(field));
  if(explicit&&typeof explicit==='object')return DEDUCTION_FIELDS.filter(field=>explicit[field]);
  return item.manual_deductions?STATUTORY_DEDUCTION_FIELDS:[];
}

function FormattedMoneyInput({value,onChange,onNegative,onBlur,...props}){
  const handleChange=e=>{
    const raw=e.target.value;
    if(/[-−]/.test(raw)){onNegative?.();return}
    const caret=e.target.selectionStart??raw.length;
    const digitsBefore=raw.slice(0,caret).replace(/\D/g,'').length;
    const digits=raw.replace(/\D/g,'').replace(/^0+(?=\d)/,'');
    onChange(digits?Number(digits):'');
    const formatted=formatMoneyDigits(digits);
    requestAnimationFrame(()=>{
      if(document.activeElement!==e.target)return;
      let seen=0,pos=0;
      for(let index=0;index<formatted.length;index++){
        if(/\d/.test(formatted[index]))seen++;
        if(seen===digitsBefore){pos=index+1;break}
      }
      e.target.setSelectionRange(pos,pos);
    });
  };
  return <span className="payroll-currency-entry">
    <input
      {...props}
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={formatMoneyDigits(value)}
      onChange={handleChange}
      onBlur={onBlur}
    />
    <span aria-hidden="true">₫</span>
  </span>;
}

function formatMoneyDigits(value){
  const digits=String(value??'').replace(/\D/g,'').replace(/^0+(?=\d)/,'');
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g,'.');
}

function PayrollItemForm({item,isLocked,done,onCancel}){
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
    late_penalty:item.late_penalty??0,
    other_deduction:item.other_deduction??0,
    note:item.note||''
  });
  const [busy,setBusy]=useState(false),[error,setError]=useState('');

  const standardDays=Math.max(1,Number(item.standard_work_days)||26);
  const actualDays=Math.max(0,Number(f.actual_work_days)||0);
  const salaryByDays=Math.round((Number(item.applied_salary)||0)*Math.min(actualDays,standardDays*2)/standardDays);
  const effectiveAllowance=actualDays<=0?0:(Number(f.allowance_total)||0);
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
    if(error)return;
    for(const field of ['actual_work_days','allowance_total','overtime_hours','overtime_pay','bonus','other_income',...ALL_DEDUCTION_FIELDS]){
      if(!isValidNumber(f[field],{min:0,max:1_000_000_000_000})){setError('Ngày công, giờ OT, thu nhập và khấu trừ phải là số không âm hợp lệ.');return}
    }
    const workDays=Number(f.actual_work_days);
    if(Math.abs(workDays*4-Math.round(workDays*4))>1e-6||workDays>standardDays*2){setError('Ngày công phải theo bước 0,25 và không vượt quá 2 lần công chuẩn.');return}
    if(Number(f.overtime_hours)*2%1!==0){setError('Giờ OT phải theo bước 0,5 giờ.');return}
    if(!isValidNumber(f.tax_dependents,{min:0,max:100,integer:true})){setError('Số người phụ thuộc phải là số nguyên từ 0 đến 100.');return}

    const gross=Math.max(0,previewGross);
    const totalDeduction=ALL_DEDUCTION_FIELDS.reduce((sum,field)=>sum+(Number(f[field])||0),0);
    const exceedsGross=ALL_DEDUCTION_FIELDS.find(field=>(Number(f[field])||0)>gross);
    if(exceedsGross){setError(`${DEDUCTION_LABELS[exceedsGross]} không được vượt Gross tạm tính (${money(gross)}).`);return}
    if(totalDeduction>gross){setError(`Tổng khấu trừ (${money(totalDeduction)}) không được vượt Gross tạm tính (${money(gross)}).`);return}

    // Build payload cleanly: ONLY include deduction keys that the user actually modified
    // so editing bonus/advance/late_penalty/note never freezes manual_deductions = true!
    const payload={
      actual_work_days:Number(f.actual_work_days)||0,
      allowance_total:Number(f.allowance_total)||0,
      overtime_hours:Number(f.overtime_hours)||0,
      overtime_pay:Number(f.overtime_pay)||0,
      bonus:Number(f.bonus)||0,
      other_income:Number(f.other_income)||0,
      tax_dependents:Number(f.tax_dependents)||0,
      advance_deduction:Number(f.advance_deduction)||0,
      late_penalty:Number(f.late_penalty)||0,
      note:f.note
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

  return <form className="form-stack payroll-item-editor" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="pe-header-card">
      <div className="pe-emp">
        <span className="pe-avatar"><Calculator size={18}/></span>
        <div>
          <strong>{item.employee?.full_name||`NV #${item.employee_id}`}</strong>
          <small>{item.employee?.employee_code||''} · Mức áp dụng: {money(item.applied_salary)} / {standardDays} công</small>
        </div>
      </div>
      <div className="pe-live-kpis">
        <div><small>Gross tạm tính</small><strong>{money(previewGross)}</strong></div>
        <div><small>Tổng khấu trừ</small><strong className="ded">{money(previewDeduction)}</strong></div>
        <div className="net-pill"><small>Thực lãnh tạm tính</small><strong>{money(previewNet)}</strong></div>
      </div>
    </div>

    <div className="pe-grid">
      <section className="pe-section">
        <div className="pe-section-head">
          <h4>Công &amp; Thu nhập</h4>
          <small>Lương theo công tạm tính: {money(salaryByDays)}</small>
        </div>
        <div className="pe-fields-grid">
          <label>Ngày công thực tế<input type="number" min="0" step="0.25" disabled={isLocked} value={f.actual_work_days} onChange={e=>set('actual_work_days',e.target.value)}/></label>
          <label>Phụ cấp kỳ này<FormattedMoneyInput disabled={isLocked} value={f.allowance_total} onChange={v=>set('allowance_total',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Số người phụ thuộc<input type="number" min="0" step="1" disabled={isLocked} value={f.tax_dependents} onChange={e=>set('tax_dependents',e.target.value)}/></label>
          <label>Giờ tăng ca (OT)<input type="number" min="0" step="0.5" disabled={isLocked} value={f.overtime_hours} onChange={e=>set('overtime_hours',e.target.value)}/></label>
          <label>Tiền tăng ca (OT)<FormattedMoneyInput disabled={isLocked} value={f.overtime_pay} onChange={v=>set('overtime_pay',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thưởng<FormattedMoneyInput disabled={isLocked} value={f.bonus} onChange={v=>set('bonus',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thu nhập khác<FormattedMoneyInput disabled={isLocked} value={f.other_income} onChange={v=>set('other_income',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
      </section>

      <section className="pe-section">
        <div className="pe-section-head">
          <h4>Khấu trừ, Tạm ứng &amp; Phạt</h4>
          <small>Chỉ khóa thủ công BH/TNCN khi bạn trực tiếp thay đổi giá trị</small>
        </div>
        <div className="pe-fields-grid">
          <label>BHXH<FormattedMoneyInput disabled={isLocked} value={f.social_insurance_employee} onChange={v=>setDeduction('social_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHYT<FormattedMoneyInput disabled={isLocked} value={f.health_insurance_employee} onChange={v=>setDeduction('health_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHTN<FormattedMoneyInput disabled={isLocked} value={f.unemployment_insurance_employee} onChange={v=>setDeduction('unemployment_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thuế TNCN<FormattedMoneyInput disabled={isLocked} value={f.personal_income_tax} onChange={v=>setDeduction('personal_income_tax',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Tạm ứng<FormattedMoneyInput disabled={isLocked} value={f.advance_deduction} onChange={v=>setDeduction('advance_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Phạt đi muộn<FormattedMoneyInput disabled={isLocked} value={f.late_penalty} onChange={v=>setDeduction('late_penalty',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Khấu trừ khác<FormattedMoneyInput disabled={isLocked} value={f.other_deduction} onChange={v=>setDeduction('other_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
      </section>
    </div>

    <label className="pe-note-field"><span>Ghi chú kỳ lương</span><textarea rows="2" disabled={isLocked} value={f.note} onChange={e=>set('note',e.target.value)} placeholder="Ghi chú kỳ lương, truy thu, tạm ứng, nghỉ không lương..."/></label>
    <div className="modal-actions">
      <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button>
      <button className="btn primary" disabled={busy||isLocked}><Save/> {busy?'Đang lưu...':'Lưu & tính lại'}</button>
    </div>
  </form>;
}

function UnlockPeriodForm({currentStatus,onSubmit,onCancel}){
  const [reason,setReason]=useState('');
  const [targetStatus,setTargetStatus]=useState(currentStatus==='attendance_locked'?'draft':'calculated');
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

  return <form className="form-stack modal-form" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="payroll-policy-note" style={{margin:0}}>
      <Unlock/>
      <span>Mọi thao tác mở khóa kỳ lương đều được ghi nhận vĩnh viễn trong <strong>Nhật ký thay đổi</strong> kèm người thực hiện, thời điểm và lý do.</span>
    </div>
    <label>
      Trạng thái sau khi mở khóa
      <select value={targetStatus} onChange={e=>setTargetStatus(e.target.value)}>
        <option value="calculated">Đã tính lương (cho sửa bảng lương, giữ khóa bảng công)</option>
        <option value="draft">Nháp · Chưa chốt công (mở khóa cả bảng chấm công tháng)</option>
      </select>
    </label>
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
      <button type="submit" className="btn primary" disabled={busy||reason.trim().length<5}><Unlock size={15}/> {busy?'Đang mở khóa...':'Xác nhận mở khóa'}</button>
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
          const diffText=summarizeAuditDiff(log.old_values,log.new_values);
          return <tr key={log.id||log._id||idx}>
            <td style={{whiteSpace:'nowrap'}}>{fmtDateTime(log.created_at)}</td>
            <td><strong>{actor}</strong></td>
            <td><span className="badge neutral">{AUDIT_ACTION_LABELS[log.action]||log.action||'—'}</span></td>
            <td>{reason}</td>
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
    ['late_penalty','Phạt đi muộn'],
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

function PayrollStat({label,value,icon:Icon,tone='default'}){return <div className={`card payroll-stat payroll-stat-${tone}`}><span><Icon/></span><div><small>{label}</small><strong>{value}</strong></div></div>}

function computeCalendarStandardWorkDays(month,year){
  const m=Number(month),y=Number(year);
  if(!Number.isInteger(m)||m<1||m>12||!Number.isInteger(y)||y<2000||y>2200)return 26;
  const days=new Date(Date.UTC(y,m,0)).getUTCDate();
  let total=0;
  for(let d=1;d<=days;d++){
    const dow=new Date(Date.UTC(y,m-1,d)).getUTCDay();
    if(dow>=1&&dow<=5)total+=1;
    else if(dow===6)total+=0.5;
  }
  return total;
}

function PeriodForm({initialSettings,done,onCancel}){
  const now=new Date();
  const initMonth=now.getMonth()+1;
  const initYear=now.getFullYear();
  const [f,setF]=useState({month:initMonth,year:initYear,name:'',salary_code:'',standard_work_days:computeCalendarStandardWorkDays(initMonth,initYear),status:'draft',note:''});
  const [manualStd,setManualStd]=useState(false);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const changeMonthYear=(nextMonth,nextYear)=>{
    setF(prev=>({
      ...prev,
      month:nextMonth,
      year:nextYear,
      standard_work_days:manualStd?prev.standard_work_days:computeCalendarStandardWorkDays(nextMonth,nextYear)
    }));
  };
  const submit=async e=>{
    e.preventDefault();setError('');
    if(!isValidNumber(f.month,{min:1,max:12,integer:true})){setError('Tháng kỳ lương phải là số nguyên từ 1 đến 12.');return}
    if(!isValidNumber(f.year,{min:2000,max:2200,integer:true})){setError('Năm kỳ lương phải là số nguyên từ 2000 đến 2200.');return}
    if(!isValidNumber(f.standard_work_days,{min:1,max:31})||Number(f.standard_work_days)*2%1!==0){setError('Công chuẩn phải từ 1 đến 31 ngày và theo bước 0,5.');return}
    setBusy(true);try{const r=await api('/payroll/periods',{method:'POST',body:JSON.stringify({...f,settings_snapshot:initialSettings})});done(r.id)}catch(e){setError(e.message)}finally{setBusy(false)}
  };
  return <form className="form-stack modal-form" onSubmit={submit}>{error&&<div className="form-error">{error}</div>}<div className="two-col"><label>Tháng<input type="number" min="1" max="12" step="1" required value={f.month} onChange={e=>changeMonthYear(e.target.value,f.year)}/></label><label>Năm<input type="number" min="2000" max="2200" step="1" required value={f.year} onChange={e=>changeMonthYear(f.month,e.target.value)}/></label></div><label>Tên kỳ lương<input maxLength="120" value={f.name} onChange={e=>setF({...f,name:e.target.value})} placeholder={`Bảng lương ${f.month}/${f.year}`}/></label><div className="two-col"><label>Mã kỳ lương<input maxLength="40" value={f.salary_code} onChange={e=>setF({...f,salary_code:e.target.value})}/></label><label>Công chuẩn (tự tính theo lịch T2–T6 + ½ T7)<input type="number" min="1" max="31" step="0.5" required value={f.standard_work_days} onChange={e=>{setManualStd(true);setF({...f,standard_work_days:e.target.value})}}/></label></div><label>Ghi chú<textarea rows="3" maxLength="2000" value={f.note} onChange={e=>setF({...f,note:e.target.value})}/></label><div className="modal-actions"><button type="button" className="btn" onClick={onCancel} disabled={busy}>Hủy</button><button className="btn primary" disabled={busy}><Plus/> {busy?'Đang tạo...':'Tạo & nạp nhân sự'}</button></div></form>;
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
          <input type="number" min="0" step="100000" value={f.si_bhxh_bhyt_cap} disabled={!canEdit} onChange={e=>set('si_bhxh_bhyt_cap',e.target.value)}/>
          <small style={{color:'var(--muted)',fontSize:11.5}}>46.800.000 ₫ (H1/2026) · 50.600.000 ₫ từ 01/07/2026</small>
        </label>
        <label>
          Trần BHTN (₫ · 20 × LTT vùng)
          <input type="number" min="0" step="100000" value={f.si_bhtn_cap} disabled={!canEdit} onChange={e=>set('si_bhtn_cap',e.target.value)}/>
          <small style={{color:'var(--muted)',fontSize:11.5}}>Sàn đóng BHXH vùng hiện chọn: {money(f.si_floor)}</small>
        </label>
      </div>
      <div className="two-col">
        <label>Giảm trừ bản thân (₫)<input type="number" min="0" step="100000" value={f.personal_deduction} disabled={!canEdit} onChange={e=>set('personal_deduction',e.target.value)}/></label>
        <label>Giảm trừ / người phụ thuộc (₫)<input type="number" min="0" step="100000" value={f.dependent_deduction} disabled={!canEdit} onChange={e=>set('dependent_deduction',e.target.value)}/></label>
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
          <label>Đến (₫/tháng)<input type="number" disabled={!canEdit||i===f.pit_brackets.length-1} placeholder={i===f.pit_brackets.length-1?'Không giới hạn':''} value={b.up_to??''} onChange={e=>setF(x=>({...x,pit_brackets:x.pit_brackets.map((v,j)=>j===i?{...v,up_to:e.target.value}:v)}))}/></label>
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
