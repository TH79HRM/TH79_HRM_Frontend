import {useEffect,useMemo,useState} from 'react';
import {Calculator,CalendarDays,Eye,Info,Plus,RefreshCw,Save,Search,Settings2,UsersRound,WalletCards} from 'lucide-react';
import {api} from '../lib/api';
import {Loading,PageHeader,Badge,Modal,Empty,Toast} from '../components/ui';
import PayslipModal from '../components/PayslipModal';
import {fmtDate,money} from '../lib/format';
import {useAuth} from '../hooks/useAuth';
import {isValidNumber} from '../lib/validation';

const LEGAL_DEFAULTS_2026={
  effective_year:2026,
  effective_from:'2026-01-01',
  version:'LEGAL-2026-v1',
  bhxh_employee_rate:8,
  bhyt_employee_rate:1.5,
  bhtn_employee_rate:1,
  personal_deduction:15500000,
  dependent_deduction:6200000,
  pit_brackets:[
    {up_to:10000000,rate:5},
    {up_to:30000000,rate:10},
    {up_to:60000000,rate:20},
    {up_to:100000000,rate:30},
    {up_to:null,rate:35}
  ]
};

export default function Payroll(){
  const {has,user}=useAuth();
  const canViewSensitive=has('employee.sensitive.view');
  const canEditSettings=Boolean(user?.isSuperAdmin);
  const [summary,setSummary]=useState(null);
  const [activeId,setActiveId]=useState('');
  const [detail,setDetail]=useState(null);
  const [detailLoading,setDetailLoading]=useState(false);
  const [detailError,setDetailError]=useState('');
  const [openPeriod,setOpenPeriod]=useState(false);
  const [openSettings,setOpenSettings]=useState(false);
  const [payslip,setPayslip]=useState(null);
  const [editItem,setEditItem]=useState(null);
  const [busy,setBusy]=useState(false);
  const [toast,setToast]=useState(null);
  const [query,setQuery]=useState('');
  const [modeFilter,setModeFilter]=useState('all');

  const notify=(message,tone='success')=>setToast({message,tone,key:Date.now()});
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),3600);return()=>clearTimeout(t)},[toast]);

  const loadSummary=async(selectNewest=false)=>{
    const r=await api('/payroll');setSummary(r);
    if(selectNewest||!activeId){const first=(r.periods||[])[0];if(first)setActiveId(periodKey(first))}
  };
  useEffect(()=>{loadSummary(true).catch(e=>notify(e.message,'error'))},[]);
  useEffect(()=>{
    if(!activeId){setDetail(null);setDetailLoading(false);setDetailError('');return}
    let active=true;
    setDetail(null);
    setDetailLoading(true);
    setDetailError('');
    fetchPayrollDetail(activeId,canViewSensitive).then(({detail:r,lookupFailures})=>{
      if(!active)return;
      setDetail(r);
      setDetailLoading(false);
      if(lookupFailures)notify(`Không tải được thông tin bổ sung của ${lookupFailures} nhân viên.`,'error');
    }).catch(e=>{
      if(!active)return;
      setDetailLoading(false);
      setDetailError(e.message||'Không thể tải dữ liệu kỳ lương.');
      notify(e.message,'error');
    });
    return()=>{active=false};
  },[activeId,canViewSensitive]);

  const reloadDetail=async()=>{
    if(!activeId)return;
    setDetailError('');
    const {detail:r,lookupFailures}=await fetchPayrollDetail(activeId,canViewSensitive);
    setDetail(r);
    if(lookupFailures)notify(`Không tải được thông tin bổ sung của ${lookupFailures} nhân viên.`,'error');
    await loadSummary(false);
  };
  const periods=summary?.periods||[];
  const period=detail?.period;
  const items=detail?.items||[];
  const filteredItems=useMemo(()=>{
    const q=query.trim().toLowerCase();
    return items.filter(item=>{
      const e=item.employee||{};
      const isManual=Boolean(item.manual_deductions)||manualDeductionFields(item).length>0;
      if(modeFilter==='manual'&&!isManual)return false;
      if(modeFilter==='auto'&&isManual)return false;
      if(!q)return true;
      return `${e.full_name||''} ${e.employee_code||''} ${e.position_name||''}`.toLowerCase().includes(q);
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
    const id=item.manage_id||item.id;
    if(!id)return notify('Dòng lương chưa có định danh hợp lệ.','error');
    try{
      const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/items/${encodeURIComponent(id)}`,{method:'PUT',body:JSON.stringify(patch)});
      const changedManualFields=DEDUCTION_FIELDS.filter(field=>Object.prototype.hasOwnProperty.call(patch,field)&&Number(patch[field]||0)!==Number(item[field]||0));
      const hasServerFieldMetadata=['manual_deduction_fields','manually_edited_fields','manual_fields'].some(field=>Array.isArray(r.item?.[field])||(r.item?.[field]&&typeof r.item[field]==='object'));
      const manualFields=hasServerFieldMetadata?manualDeductionFields(r.item):[...new Set([...manualDeductionFields(item),...changedManualFields])];
      const savedItem=patch.force_auto
        ?{...r.item,manual_deductions:false,manual_deduction_fields:[],manually_edited_fields:[],manual_fields:[]}
        :changedManualFields.length||manualFields.length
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

  const syncEmployees=async()=>{setBusy(true);try{const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/sync-employees`,{method:'POST'});notify(r.message);await reloadDetail()}catch(e){notify(e.message,'error')}finally{setBusy(false)}};
  const syncAttendance=async()=>{setBusy(true);try{const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/sync-attendance`,{method:'POST'});notify(r.message);await reloadDetail()}catch(e){notify(e.message,'error')}finally{setBusy(false)}};
  const recalculate=async()=>{setBusy(true);try{const r=await api(`/payroll/periods/${encodeURIComponent(activeId)}/recalculate`,{method:'POST'});notify(r.message);await reloadDetail()}catch(e){notify(e.message,'error')}finally{setBusy(false)}};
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
  const settingsSnapshot=normalizeSettings(period?.settings_snapshot||period?.payroll_settings_snapshot||detail?.settings_snapshot||detail?.settings);
  const settingVersions=Array.isArray(detail?.settings_versions)?detail.settings_versions:Array.isArray(detail?.settings_history)?detail.settings_history:[];

  return <>
    {toast&&<Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={()=>setToast(null)}/>}    
    <PageHeader title="Bảng lương & phiếu lương" subtitle="Tự động lấy nhân sự và cấu hình lương, kế toán nhập ngày công rồi hệ thống tính gross, khấu trừ và thực lãnh." actions={<>
      {(has('payroll.view')||has('payroll.manage'))&&<button className="btn ghost" onClick={()=>setOpenSettings(true)}><Settings2/> Mặc định pháp lý 2026</button>}
      {has('payroll.manage')&&<button className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus/> Tạo kỳ lương</button>}
    </>}/>

    <section className="payroll-period-strip" style={{maxWidth:'100%',minWidth:0}}>
      {periods.map(p=><button
        key={periodKey(p)}
        type="button"
        style={{maxWidth:'min(320px, 100%)',flex:'0 0 auto',boxSizing:'border-box'}}
        className={`payroll-period-card ${String(activeId)===String(periodKey(p))?'active':''}`}
        onClick={()=>setActiveId(periodKey(p))}
      >
        <span><CalendarDays/></span>
        <div>
          <strong>{formatPeriodName(p)}</strong>
          <small>{formatPeriodCode(p)}</small>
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
      {has('payroll.manage')&&<button type="button" className="btn primary" onClick={()=>setOpenPeriod(true)}><Plus size={16}/> Tạo kỳ lương đầu tiên</button>}
    </section>}

    {activeId&&detailLoading&&!period&&<Loading label="Đang tải chi tiết kỳ lương..."/>}

    {activeId&&!detailLoading&&detailError&&!period&&<section className="card" style={{padding:'28px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
      <Empty title="Không thể tải chi tiết kỳ lương" detail={detailError}/>
      <button type="button" className="btn primary" onClick={()=>reloadDetail().catch(e=>setDetailError(e.message))}><RefreshCw size={15}/> Thử tải lại</button>
    </section>}

    {period&&<>
      <section className="payroll-summary-grid">
        <PayrollStat label="Nhân sự" value={items.length} icon={UsersRound} tone="info"/>
        <PayrollStat label="Tổng Gross" value={money(reconciliation.totalGross)} icon={WalletCards} tone="primary"/>
        <PayrollStat label="Khấu trừ" value={money(reconciliation.totalDeduction)} icon={Calculator} tone="warning"/>
        <PayrollStat label="Thực lãnh" value={money(reconciliation.totalNet)} icon={Save} tone="success"/>
      </section>

      {reconciliation.hasGap&&<div className="payroll-policy-note" role="status">
        <Info/>
        <span>
          <strong>Đối soát Gross − Khấu trừ ({money(reconciliation.rawNetSum)}) vs Thực lãnh ({money(reconciliation.totalNet)}):</strong> chênh {money(reconciliation.diff)} do {reconciliation.clampedCount>0?`${reconciliation.clampedCount} nhân sự có tổng khấu trừ vượt Gross được giới hạn thực lãnh tối thiểu 0 ₫`:'giới hạn thực lãnh tối thiểu 0 ₫ ở từng phiếu lương'}.
        </span>
      </div>}

      <section className="card payroll-workspace">
        <div className="card-head payroll-workspace-head"><div><h3>{formatPeriodName(period)}</h3><p>Công chuẩn {period.standard_work_days||26} ngày · khoản khấu trừ tự lưu khi rời ô.</p></div><div className="payroll-tools">
          <span className="internal-data">{settingsSnapshot.version||'Mặc định pháp lý 2026'}</span>
          {has('payroll.manage')&&<button className="btn ghost small" disabled={busy} onClick={syncEmployees}><UsersRound/> Đồng bộ nhân sự</button>}
          {has('payroll.manage')&&<button className="btn ghost small" disabled={busy} onClick={syncAttendance}><CalendarDays/> Đồng bộ công &amp; OT</button>}
          {has('payroll.manage')&&items.length>0&&<button className="btn primary small" disabled={busy} onClick={recalculate}><RefreshCw/> Tính lại theo quy định</button>}
        </div></div>

        {!items.length?<div style={{padding:'36px 20px',textAlign:'center',display:'flex',flexDirection:'column',alignItems:'center',gap:12}}>
          <div style={{width:52,height:52,borderRadius:14,background:'#eff6ff',color:'#2563eb',display:'grid',placeItems:'center'}}><Calculator size={24}/></div>
          <div>
            <h4 style={{margin:'0 0 6px',fontSize:16}}>Kỳ {formatPeriodName(period)} chưa có dữ liệu bảng lương</h4>
            <p style={{margin:0,color:'var(--muted)',fontSize:13.5,maxWidth:500}}>
              {has('payroll.manage')
                ?'Chưa có dòng lương nào được tạo cho kỳ này. Bấm nút bên dưới để nạp nhân sự đang làm việc, đồng bộ công & OT và tính lương tự động.'
                :'Chưa có dòng lương nào được khởi tạo cho kỳ này. Vui lòng liên hệ bộ phận Kế toán / Nhân sự để tính lương.'}
            </p>
          </div>
          {has('payroll.manage')&&<div style={{display:'flex',gap:10,flexWrap:'wrap',justifyContent:'center',marginTop:4}}>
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
            <thead><tr><th>Nhân viên</th><th className="num">Lương áp dụng</th><th>Ngày công</th><th className="num">Thu nhập (Gross)</th><th className="num">Khấu trừ</th><th className="num">Thực lãnh</th><th className="num actions-col">Thao tác</th></tr></thead>
            <tbody>{filteredItems.map(item=><PayrollRow key={item.manage_id||item.id} item={item} canEdit={has('payroll.manage')} canViewSensitive={canViewSensitive} localPatch={patch=>localPatch(item,patch)} save={patch=>saveItem(item,patch)} openPayslip={()=>openPayslip(item)} openEditor={()=>setEditItem(item)}/>)}</tbody>
          </table>{!filteredItems.length&&<Empty title="Không tìm thấy nhân viên phù hợp" detail="Thử xóa từ khóa tìm kiếm hoặc đổi bộ lọc."/>}</div>
        </>}
      </section>
    </>}

    <Modal open={openPeriod} onClose={()=>setOpenPeriod(false)} title="Tạo kỳ lương"><PeriodForm initialSettings={normalizeSettings(detail?.settings)} done={async id=>{setOpenPeriod(false);if(!id)return;await loadSummary(false);setActiveId(String(id));notify('Đã tạo kỳ lương và tự nạp nhân sự.')}} onCancel={()=>setOpenPeriod(false)}/></Modal>
    <Modal open={openSettings} onClose={()=>setOpenSettings(false)} title="Mặc định pháp lý 2026" wide><SettingsForm initial={detail?.settings||LEGAL_DEFAULTS_2026} versions={settingVersions} canEdit={canEditSettings} done={async()=>{setOpenSettings(false);notify('Đã lưu phiên bản cấu hình.');if(activeId)await reloadDetail()}} onCancel={()=>setOpenSettings(false)}/></Modal>
    <Modal open={Boolean(editItem)} onClose={()=>setEditItem(null)} title={`Chi tiết lương — ${editItem?.employee?.full_name||''}`} wide>
      {editItem&&<PayrollItemForm item={editItem} onCancel={()=>setEditItem(null)} done={async patch=>{const ok=await saveItem(editItem,patch);if(ok){setEditItem(null);notify('Đã cập nhật chi tiết lương.')}}}/>}
    </Modal>
    <PayslipModal data={payslip} onClose={()=>setPayslip(null)} notify={notify}/>
  </>;
}

function PayrollRow({item,canEdit,canViewSensitive,localPatch,save,openPayslip,openEditor}){
  const e=item.employee||{};
  const age=canViewSensitive?employeeAge(e.date_of_birth):null;
  const manualFields=manualDeductionFields(item);
  const isManual=Boolean(item.manual_deductions)||manualFields.length>0;
  const num=(field,value)=>{localPatch({[field]:value});};
  const commit=(field,value)=>save({[field]:Number(value)||0});
  const totalInsurance=(Number(item.social_insurance_employee)||0)+(Number(item.health_insurance_employee)||0)+(Number(item.unemployment_insurance_employee)||0);
  const rawNet=(Number(item.gross_salary)||0)-(Number(item.total_deduction)||0);
  const displayNet=Math.max(0,Number(item.net_salary??rawNet)||0);
  const isClamped=rawNet<0;
  return <tr className={isManual?'manual-deduction-row':''}>
    <td className="payroll-person">
      <div className="payroll-person-top">
        <strong>{e.full_name||`NV #${item.employee_id}`}</strong>
        {isManual&&<span className="payroll-mode-badge manual">Chỉnh tay</span>}
      </div>
      <small>{e.employee_code||''}{e.position_name?` · ${e.position_name}`:''}{age!==null?` · ${age}t`:''}</small>
    </td>
    <td className="money-cell applied"><strong>{money(item.applied_salary)}</strong></td>
    <td className="payroll-days-cell">{canEdit?<div className="payroll-days-inline"><input className="payroll-number days" type="number" min="0" step="0.5" value={item.actual_work_days??0} onChange={e=>num('actual_work_days',e.target.value)} onBlur={e=>commit('actual_work_days',e.target.value)}/><span>/ {item.standard_work_days||26}</span></div>:<span>{item.actual_work_days} / {item.standard_work_days||26}</span>}</td>
    <td className="money-cell gross"><strong>{money(item.gross_salary)}</strong></td>
    <td className="money-cell"><strong>{money(item.total_deduction)}</strong></td>
    <td className="money-cell net">
      <strong>{money(displayNet)}</strong>
      {isClamped&&<small title="Khấu trừ vượt Gross, thực lãnh được giữ ở mức 0 ₫">Âm {money(Math.abs(rawNet))} → giữ 0 ₫</small>}
    </td>
    <td><div className="row-actions">{canEdit&&<button type="button" className="icon-button small" title="Chỉnh chi tiết lương, khấu trừ, OT, thưởng" aria-label="Chỉnh chi tiết lương, khấu trừ, OT, thưởng" onClick={openEditor}><Calculator/></button>}<button type="button" className="icon-button small" title="Xem phiếu lương & tải PDF" aria-label="Xem phiếu lương & tải PDF" onClick={openPayslip}><Eye/></button>{canEdit&&isManual&&<button type="button" className="icon-button small" title="Khôi phục tự động" aria-label="Khôi phục tự động" onClick={()=>save({force_auto:true,manual_deductions:false})}><RefreshCw/></button>}</div></td>
  </tr>;
}

const DEDUCTION_FIELDS=['social_insurance_employee','health_insurance_employee','unemployment_insurance_employee','personal_income_tax','other_deduction'];
function manualDeductionFields(item){
  const explicit=item.manual_deduction_fields||item.manually_edited_fields||item.manual_fields;
  if(Array.isArray(explicit))return explicit.filter(field=>DEDUCTION_FIELDS.includes(field));
  if(explicit&&typeof explicit==='object')return DEDUCTION_FIELDS.filter(field=>explicit[field]);
  return item.manual_deductions?DEDUCTION_FIELDS:[];
}

function PayrollDeductionInput({item,field,manuallyEdited,save}){
  const [value,setValue]=useState(item[field]??0);
  const [error,setError]=useState('');
  useEffect(()=>{setValue(item[field]??0);setError('')},[item[field]]);
  const change=next=>{
    const amount=Number(next)||0;
    const current=Number(item[field])||0;
    const gross=Math.max(0,Number(item.gross_salary)||0);
    const otherDeductions=DEDUCTION_FIELDS.reduce((sum,key)=>sum+(key===field?0:Number(item[key])||0),0);
    if(amount>gross&&amount>current){setValue(next);setError(`Không được vượt Gross (${money(gross)}).`);return}
    if(amount+otherDeductions>gross&&amount>current){setValue(next);setError(`Tổng khấu trừ vượt Gross (${money(gross)}).`);return}
    setValue(next);
    setError('');
  };

  const blur=async()=>{
    if(error)return;
    const amount=Number(value)||0;
    const current=Number(item[field])||0;
    const gross=Math.max(0,Number(item.gross_salary)||0);
    const otherDeductions=DEDUCTION_FIELDS.reduce((sum,key)=>sum+(key===field?0:Number(item[key])||0),0);
    if(amount===current){setError('');return}
    if(amount>gross&&amount>current){
      setError(`Không được vượt Gross (${money(gross)}).`);
      return;
    }
    if(amount+otherDeductions>gross&&amount>current){
      setError(`Tổng khấu trừ vượt Gross (${money(gross)}).`);
      return;
    }
    if(!await save({[field]:amount})){
      setError('Lưu thất bại. Kiểm tra thông báo rồi thử lại.');
      return;
    }
    setValue(amount);
    setError('');
  };
  const errorId=`deduction-error-${String(item.manage_id||item.id||item.employee_id)}-${field}`;
  return <div className="payroll-money-input-wrap">
    <FormattedMoneyInput
      className={`payroll-number deduction ${manuallyEdited?'manually-edited':''}`}
      value={value}
      onChange={change}
      onNegative={()=>setError('Không cho phép số âm.')}
      onBlur={blur}
      aria-invalid={Boolean(error)}
      aria-describedby={error?errorId:undefined}
      aria-label={DEDUCTION_LABELS[field]}
    />
    {error&&<small className="payroll-input-error" id={errorId} role="alert">{error}</small>}
  </div>;
}

const DEDUCTION_LABELS={
  social_insurance_employee:'BHXH',
  health_insurance_employee:'BHYT',
  unemployment_insurance_employee:'BHTN',
  personal_income_tax:'TNCN',
  other_deduction:'Khấu trừ khác'
};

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

function PayrollItemForm({item,done,onCancel}){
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
    other_deduction:item.other_deduction??0,
    note:item.note||''
  });
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const set=(k,v)=>setF(x=>({...x,[k]:v}));
  const setDeduction=(field,value)=>{
    const amount=Number(value)||0;
    const current=Number(f[field])||0;
    const gross=Math.max(0,Number(item.gross_salary)||0);
    const total=DEDUCTION_FIELDS.reduce((sum,key)=>sum+(key===field?amount:Number(f[key])||0),0);
    if(amount>gross&&amount>current){setError(`${DEDUCTION_LABELS[field]} không được vượt Gross (${money(gross)}).`);return}
    if(total>gross&&amount>current){setError(`Tổng khấu trừ không được vượt Gross (${money(gross)}).`);return}
    set(field,value);
    setError('');
  };
  const submit=async e=>{
    e.preventDefault();
    if(error)return;
    for(const field of ['actual_work_days','allowance_total','overtime_hours','overtime_pay','bonus','other_income','social_insurance_employee','health_insurance_employee','unemployment_insurance_employee','personal_income_tax','other_deduction']){
      if(!isValidNumber(f[field],{min:0,max:1_000_000_000_000})){setError('Ngày công, giờ OT, thu nhập và khấu trừ phải là số không âm hợp lệ.');return}
    }
    if(Number(f.actual_work_days)*2%1!==0||Number(f.actual_work_days)>Number(item.standard_work_days||26)*2){setError('Ngày công phải theo bước 0,5 và không vượt quá 2 lần công chuẩn.');return}
    if(Number(f.overtime_hours)*2%1!==0){setError('Giờ OT phải theo bước 0,5 giờ.');return}
    if(!isValidNumber(f.tax_dependents,{min:0,max:100,integer:true})){setError('Số người phụ thuộc phải là số nguyên từ 0 đến 100.');return}
    const gross=Math.max(0,Number(item.gross_salary)||0);
    const totalDeduction=DEDUCTION_FIELDS.reduce((sum,field)=>sum+(Number(f[field])||0),0);
    const exceedsGross=DEDUCTION_FIELDS.find(field=>(Number(f[field])||0)>gross);
    if(exceedsGross){setError(`${DEDUCTION_LABELS[exceedsGross]} không được vượt Gross (${money(gross)}).`);return}
    if(totalDeduction>gross){setError(`Tổng khấu trừ (${money(totalDeduction)}) không được vượt Gross (${money(gross)}).`);return}
    setError('');setBusy(true);try{await done(f)}finally{setBusy(false)}
  };
  const standardDays=Math.max(1,Number(item.standard_work_days)||26);
  const salaryByDays=Math.round((Number(item.applied_salary)||0)*(Number(f.actual_work_days)||0)/standardDays);
  const previewGross=salaryByDays+(Number(f.allowance_total)||0)+(Number(f.overtime_pay)||0)+(Number(f.bonus)||0)+(Number(f.other_income)||0);
  const previewDeduction=DEDUCTION_FIELDS.reduce((sum,key)=>sum+(Number(f[key])||0),0);
  const previewNet=Math.max(0,previewGross-previewDeduction);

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
          <label>Ngày công thực tế<input type="number" min="0" step="0.5" value={f.actual_work_days} onChange={e=>set('actual_work_days',e.target.value)}/></label>
          <label>Phụ cấp kỳ này<FormattedMoneyInput value={f.allowance_total} onChange={v=>set('allowance_total',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Số người phụ thuộc<input type="number" min="0" step="1" value={f.tax_dependents} onChange={e=>set('tax_dependents',e.target.value)}/></label>
          <label>Giờ tăng ca (OT)<input type="number" min="0" step="0.5" value={f.overtime_hours} onChange={e=>set('overtime_hours',e.target.value)}/></label>
          <label>Tiền tăng ca (OT)<FormattedMoneyInput value={f.overtime_pay} onChange={v=>set('overtime_pay',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thưởng<FormattedMoneyInput value={f.bonus} onChange={v=>set('bonus',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thu nhập khác<FormattedMoneyInput value={f.other_income} onChange={v=>set('other_income',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
      </section>

      <section className="pe-section">
        <div className="pe-section-head">
          <h4>Khấu trừ (Chỉnh tay)</h4>
          <small>Chuyển sang thủ công khi sửa trực tiếp</small>
        </div>
        <div className="pe-fields-grid">
          <label>BHXH<FormattedMoneyInput value={f.social_insurance_employee} onChange={v=>setDeduction('social_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHYT<FormattedMoneyInput value={f.health_insurance_employee} onChange={v=>setDeduction('health_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>BHTN<FormattedMoneyInput value={f.unemployment_insurance_employee} onChange={v=>setDeduction('unemployment_insurance_employee',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Thuế TNCN<FormattedMoneyInput value={f.personal_income_tax} onChange={v=>setDeduction('personal_income_tax',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
          <label>Khấu trừ khác<FormattedMoneyInput value={f.other_deduction} onChange={v=>setDeduction('other_deduction',v)} onNegative={()=>setError('Không cho phép số âm.')}/></label>
        </div>
      </section>
    </div>

    <label className="pe-note-field"><span>Ghi chú kỳ lương</span><textarea rows="2" value={f.note} onChange={e=>set('note',e.target.value)} placeholder="Ghi chú kỳ lương, truy thu, nghỉ không lương..."/></label>
    <div className="modal-actions"><button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>Hủy</button><button className="btn primary" disabled={busy}><Save/> {busy?'Đang lưu...':'Lưu & tính lại'}</button></div>
  </form>;
}

function PayrollStat({label,value,icon:Icon,tone='default'}){return <div className={`card payroll-stat payroll-stat-${tone}`}><span><Icon/></span><div><small>{label}</small><strong>{value}</strong></div></div>}

function PeriodForm({initialSettings,done,onCancel}){
  const now=new Date();
  const [f,setF]=useState({month:now.getMonth()+1,year:now.getFullYear(),name:'',salary_code:'',standard_work_days:26,status:'draft',note:''});
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const submit=async e=>{
    e.preventDefault();setError('');
    if(!isValidNumber(f.month,{min:1,max:12,integer:true})){setError('Tháng kỳ lương phải là số nguyên từ 1 đến 12.');return}
    if(!isValidNumber(f.year,{min:2000,max:2200,integer:true})){setError('Năm kỳ lương phải là số nguyên từ 2000 đến 2200.');return}
    if(!isValidNumber(f.standard_work_days,{min:1,max:31})||Number(f.standard_work_days)*2%1!==0){setError('Công chuẩn phải từ 1 đến 31 ngày và theo bước 0,5.');return}
    setBusy(true);try{const r=await api('/payroll/periods',{method:'POST',body:JSON.stringify({...f,settings_snapshot:initialSettings})});done(r.id)}catch(e){setError(e.message)}finally{setBusy(false)}
  };
  return <form className="form-stack modal-form" onSubmit={submit}>{error&&<div className="form-error">{error}</div>}<div className="two-col"><label>Tháng<input type="number" min="1" max="12" step="1" required value={f.month} onChange={e=>setF({...f,month:e.target.value})}/></label><label>Năm<input type="number" min="2000" max="2200" step="1" required value={f.year} onChange={e=>setF({...f,year:e.target.value})}/></label></div><label>Tên kỳ lương<input maxLength="120" value={f.name} onChange={e=>setF({...f,name:e.target.value})} placeholder={`Bảng lương ${f.month}/${f.year}`}/></label><div className="two-col"><label>Mã kỳ lương<input maxLength="40" value={f.salary_code} onChange={e=>setF({...f,salary_code:e.target.value})}/></label><label>Công chuẩn<input type="number" min="1" max="31" step="0.5" required value={f.standard_work_days} onChange={e=>setF({...f,standard_work_days:e.target.value})}/></label></div><label>Ghi chú<textarea rows="3" maxLength="2000" value={f.note} onChange={e=>setF({...f,note:e.target.value})}/></label><div className="modal-actions"><button type="button" className="btn" onClick={onCancel} disabled={busy}>Hủy</button><button className="btn primary" disabled={busy}><Plus/> {busy?'Đang tạo...':'Tạo & nạp nhân sự'}</button></div></form>;
}

function SettingsForm({initial,versions,canEdit,done,onCancel}){
  const [f,setF]=useState(()=>normalizeSettings(initial));
  useEffect(()=>{setF(normalizeSettings(initial))},[initial]);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const set=(k,v)=>setF(x=>({...x,[k]:v}));
  const save=async e=>{e.preventDefault();setBusy(true);setError('');try{await api('/payroll/settings',{method:'PUT',body:JSON.stringify(f)});done()}catch(e){setError(e.message)}finally{setBusy(false)}};
  const history=[...(Array.isArray(versions)?versions:[]).filter(item=>item.version!==f.version),f];
  return <form className="form-stack payroll-settings-form" onSubmit={save}>
    {error&&<div className="form-error">{error}</div>}
    <div className="payroll-settings-note"><Settings2/><span>Tham số được xác định theo ngày hiệu lực và phiên bản. Kỳ lương mới nhận snapshot cấu hình tại thời điểm tạo; kỳ cũ tiếp tục dùng snapshot đã lưu.</span></div>

    <div className="ps-section">
      <h4 className="ps-section-title">Thông tin phiên bản</h4>
      <div className="two-col">
        <label>Phiên bản<input required value={f.version} disabled={!canEdit} onChange={e=>set('version',e.target.value)}/></label>
        <label>Ngày hiệu lực<input required type="date" value={f.effective_from} disabled={!canEdit} onChange={e=>set('effective_from',e.target.value)}/></label>
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Tỷ lệ bảo hiểm &amp; Giảm trừ gia cảnh</h4>
      <div className="three-col">
        <label>BHXH NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhxh_employee_rate} disabled={!canEdit} onChange={e=>set('bhxh_employee_rate',e.target.value)}/></label>
        <label>BHYT NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhyt_employee_rate} disabled={!canEdit} onChange={e=>set('bhyt_employee_rate',e.target.value)}/></label>
        <label>BHTN NLĐ (%)<input type="number" min="0" step="0.1" value={f.bhtn_employee_rate} disabled={!canEdit} onChange={e=>set('bhtn_employee_rate',e.target.value)}/></label>
      </div>
      <div className="two-col">
        <label>Giảm trừ bản thân (₫)<input type="number" min="0" step="100000" value={f.personal_deduction} disabled={!canEdit} onChange={e=>set('personal_deduction',e.target.value)}/></label>
        <label>Giảm trừ / người phụ thuộc (₫)<input type="number" min="0" step="100000" value={f.dependent_deduction} disabled={!canEdit} onChange={e=>set('dependent_deduction',e.target.value)}/></label>
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Biểu thuế TNCN lũy tiến</h4>
      <div className="pit-brackets">
        {(f.pit_brackets||[]).map((b,i)=><div key={i} className="pit-bracket-row">
          <span className="pit-tier">Bậc {i+1}</span>
          <label>Đến (₫/tháng)<input type="number" disabled={!canEdit||i===f.pit_brackets.length-1} placeholder={i===f.pit_brackets.length-1?'Không giới hạn':''} value={b.up_to??''} onChange={e=>setF(x=>({...x,pit_brackets:x.pit_brackets.map((v,j)=>j===i?{...v,up_to:e.target.value}:v)}))}/></label>
          <label>Thuế suất (%)<input type="number" min="0" step="1" value={b.rate} disabled={!canEdit} onChange={e=>setF(x=>({...x,pit_brackets:x.pit_brackets.map((v,j)=>j===i?{...v,rate:e.target.value}:v)}))}/></label>
        </div>)}
      </div>
    </div>

    <div className="ps-section">
      <h4 className="ps-section-title">Lịch sử phiên bản</h4>
      <div className="table-wrap ps-history-wrap">
        <table>
          <thead><tr><th>Phiên bản</th><th>Hiệu lực</th><th>BHXH</th><th>BHYT</th><th>BHTN</th><th>Bản thân</th><th>Phụ thuộc</th></tr></thead>
          <tbody>{history.map((item,index)=><tr key={item.version||index}><td><strong>{item.version||'Chưa gán'}</strong></td><td>{fmtDate(item.effective_from)}</td><td>{item.bhxh_employee_rate??'—'}%</td><td>{item.bhyt_employee_rate??'—'}%</td><td>{item.bhtn_employee_rate??'—'}%</td><td>{money(item.personal_deduction)}</td><td>{money(item.dependent_deduction)}</td></tr>)}</tbody>
        </table>
      </div>
    </div>

    {!canEdit&&<div className="payroll-settings-note">Chỉ Super Admin được tạo hoặc thay đổi phiên bản cấu hình.</div>}
    <div className="modal-actions"><button type="button" className="btn ghost" onClick={onCancel}>Đóng</button>{canEdit&&<button className="btn primary" disabled={busy}><Save/> {busy?'Đang lưu...':'Lưu phiên bản mới'}</button>}</div>
  </form>;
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
  const brackets=Array.isArray(s.pit_brackets)&&s.pit_brackets.length?s.pit_brackets:LEGAL_DEFAULTS_2026.pit_brackets.map(bracket=>({...bracket}));
  return {
    ...LEGAL_DEFAULTS_2026,
    ...s,
    bhxh_employee_rate:s.bhxh_employee_rate??LEGAL_DEFAULTS_2026.bhxh_employee_rate,
    bhyt_employee_rate:s.bhyt_employee_rate??LEGAL_DEFAULTS_2026.bhyt_employee_rate,
    bhtn_employee_rate:s.bhtn_employee_rate??LEGAL_DEFAULTS_2026.bhtn_employee_rate,
    personal_deduction:s.personal_deduction??LEGAL_DEFAULTS_2026.personal_deduction,
    dependent_deduction:s.dependent_deduction??LEGAL_DEFAULTS_2026.dependent_deduction,
    effective_from:dateInput(s.effective_from)||LEGAL_DEFAULTS_2026.effective_from,
    version:s.version||LEGAL_DEFAULTS_2026.version,
    pit_brackets:brackets
  };
}

async function fetchPayrollDetail(periodId,includeBirthDate){
  const detail=await api(`/payroll/periods/${encodeURIComponent(periodId)}`);
  const items=detail.items||[];
  const employeeIds=[...new Set(items.filter(item=>{
    const employee=item.employee||{};
    return payrollEmployeeId(item)&&(!employee.full_name||!employee.position_name||(includeBirthDate&&!employee.date_of_birth));
  }).map(payrollEmployeeId))];
  if(!employeeIds.length)return {detail,lookupFailures:0};

  const results=await Promise.allSettled(employeeIds.map(async id=>{
    const result=await api(`/employees/${encodeURIComponent(id)}`);
    return [id,result.employee||result];
  }));
  const employees=new Map();
  let lookupFailures=0;
  results.forEach(result=>{
    if(result.status==='fulfilled')employees.set(result.value[0],result.value[1]);
    else lookupFailures++;
  });
  return {
    detail:{...detail,items:items.map(item=>({
      ...item,
      employee:{...item.employee,...employees.get(payrollEmployeeId(item))}
    }))},
    lookupFailures
  };
}

function payrollEmployeeId(item){
  const value=item.employee_id??item.employee?.id??item.employee?._id;
  if(value&&typeof value==='object'&&value.$oid)return String(value.$oid);
  return value===null||value===undefined||value===''?'':String(value);
}

function employeeAge(value){
  const birthDate=new Date(value);
  if(Number.isNaN(birthDate.getTime()))return null;
  const today=new Date();
  let age=today.getFullYear()-birthDate.getFullYear();
  if(today.getMonth()<birthDate.getMonth()||(today.getMonth()===birthDate.getMonth()&&today.getDate()<birthDate.getDate()))age--;
  return age>=0?age:null;
}
