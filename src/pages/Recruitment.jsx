import {useEffect,useMemo,useState} from 'react';
import {UserSearch,Users,BriefcaseBusiness,Search,Save} from 'lucide-react';
import {api} from '../lib/api';
import {Loading,PageHeader,StatCard,Badge,Modal,Empty} from '../components/ui';
import {fmtDate} from '../lib/format';
import {useAuth} from '../hooks/useAuth';
import {isValidDate,isValidNumber} from '../lib/validation';

export default function Recruitment(){
  const {has}=useAuth(),[d,setD]=useState(null),[look,setLook]=useState({branches:[],departments:[],positions:[]}),[open,setOpen]=useState(false),[q,setQ]=useState(''),[branch,setBranch]=useState(''),[status,setStatus]=useState(''),[error,setError]=useState('');
  const load=()=>Promise.all([api('/talent/recruitment'),api('/employees/lookups')])
    .then(([a,b])=>{setError('');setD(a);setLook(b)})
    .catch(err=>setError(err.message||'Không thể tải dữ liệu tuyển dụng.'));
  useEffect(()=>{load()},[]);
  const bm=new Map((look.branches||[]).map(x=>[Number(x.id),x.branch_name]));
  const jobs=useMemo(()=>!d?[]:(d.jobs||[]).filter(j=>{const hay=`${j.job_code||''} ${j.job_title||''}`.toLowerCase();return(!q||hay.includes(q.toLowerCase()))&&(!branch||Number(j.branch_id)===Number(branch))&&(!status||j.status===status)}),[d,q,branch,status]);
  if(error&&!d)return <section className="card" style={{padding:24}}><Empty title="Không thể tải tuyển dụng" detail={error}/></section>;
  if(!d)return <Loading/>;
  return <>
    <PageHeader eyebrow="TUYỂN DỤNG" title="Tuyển dụng" subtitle="Quản lý nhu cầu tuyển dụng và số lượng hồ sơ ứng viên." actions={has('recruitment.manage')&&<button className="btn primary" onClick={()=>setOpen(true)}><BriefcaseBusiness size={17}/> Tạo vị trí tuyển dụng</button>}/>
    <section className="card filter-card page-filter-card"><div className="filters recruitment-filters"><label className="search-box"><Search size={17}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Mã tuyển dụng, vị trí..."/></label><select value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Tất cả chi nhánh</option>{(look.branches||[]).map(x=><option key={x.id??x._id} value={x.id}>{x.branch_name}</option>)}</select><select value={status} onChange={e=>setStatus(e.target.value)}><option value="">Tất cả trạng thái</option><option value="open">Đang mở</option><option value="draft">Nháp</option><option value="paused">Tạm dừng</option><option value="closed">Đã đóng</option></select></div></section>
    <div className="stats-grid three"><StatCard icon={BriefcaseBusiness} label="Vị trí phù hợp" value={jobs.length} detail="Theo bộ lọc hiện tại"/><StatCard icon={Users} label="Hồ sơ ứng tuyển" value={d.candidates?.length||0} detail="Tổng ứng viên hệ thống" tone="green"/><StatCard icon={UserSearch} label="Đang mở" value={jobs.filter(x=>x.status==='open').length} detail="Đang tiếp nhận hồ sơ" tone="purple"/></div>
    <section className="card data-card"><div className="card-head"><div><h3>Vị trí tuyển dụng</h3><p>{jobs.length} kết quả</p></div></div><div className="table-wrap"><table><thead><tr><th>Mã</th><th>Vị trí</th><th>Chi nhánh</th><th>Số lượng</th><th>Ứng viên</th><th>Thời gian</th><th>Trạng thái</th></tr></thead><tbody>{jobs.map(j=><tr key={j.id??j._id}><td>{j.job_code||'—'}</td><td><strong>{j.job_title}</strong></td><td>{bm.get(Number(j.branch_id))||'Toàn công ty'}</td><td>{j.headcount||1}</td><td>{(d.applications||[]).filter(a=>Number(a.job_id)===Number(j.id)).length}</td><td>{fmtDate(j.open_date)} {j.close_date?`→ ${fmtDate(j.close_date)}`:''}</td><td><Badge value={j.status}/></td></tr>)}</tbody></table>{!jobs.length&&<Empty title="Không có vị trí phù hợp"/>}</div></section>
    <Modal open={open} onClose={()=>setOpen(false)} title="Tạo vị trí tuyển dụng"><JobForm look={look} done={()=>{setOpen(false);load()}}/></Modal>
  </>;
}
function JobForm({look,done}){
  const [f,setF]=useState({job_code:'',job_title:'',headcount:1,branch_id:'',department_id:'',position_id:'',open_date:new Date().toISOString().slice(0,10),close_date:'',status:'open',description:''});
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const set=(k,v)=>setF(x=>({...x,[k]:v}));
  const submit=async e=>{
    e.preventDefault();setError('');
    if(String(f.job_title||'').trim().length<2||String(f.job_title).trim().length>160){setError('Tên vị trí phải có từ 2 đến 160 ký tự.');return}
    if(!isValidNumber(f.headcount,{min:1,max:10000,integer:true})){setError('Số lượng tuyển phải là số nguyên từ 1 đến 10.000.');return}
    if(f.open_date&&!isValidDate(f.open_date)){setError('Ngày mở vị trí không hợp lệ.');return}
    if(f.close_date&&(!isValidDate(f.close_date)||!f.open_date||f.close_date<f.open_date)){setError('Ngày đóng phải hợp lệ và sau hoặc bằng ngày mở.');return}
    setBusy(true);
    try{await api('/talent/recruitment/jobs',{method:'POST',body:JSON.stringify(f)});done()}
    catch(ex){setError(ex.message||'Không thể lưu vị trí tuyển dụng.')}
    finally{setBusy(false)}
  };
  return <form className="form-stack modal-form" onSubmit={submit}>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <label>Tên vị trí tuyển dụng <b>*</b><input required minLength="2" maxLength="160" value={f.job_title} onChange={e=>set('job_title',e.target.value)}/></label>
    <div className="two-col"><label>Mã tuyển dụng<input maxLength="40" value={f.job_code} onChange={e=>set('job_code',e.target.value)}/></label><label>Số lượng<input type="number" min="1" max="10000" step="1" value={f.headcount} onChange={e=>set('headcount',e.target.value)}/></label></div>
    <div className="two-col"><label>Chi nhánh<select value={f.branch_id} onChange={e=>set('branch_id',e.target.value)}><option value="">Toàn công ty</option>{(look.branches||[]).map(x=><option key={x.id??x._id} value={x.id}>{x.branch_name}</option>)}</select></label><label>Phòng ban<select value={f.department_id} onChange={e=>set('department_id',e.target.value)}><option value="">Chưa chọn</option>{(look.departments||[]).map(x=><option key={x.id??x._id} value={x.id}>{x.department_name}</option>)}</select></label></div>
    <div className="two-col"><label>Chức vụ<select value={f.position_id} onChange={e=>set('position_id',e.target.value)}><option value="">Chưa chọn</option>{(look.positions||[]).map(x=><option key={x.id??x._id} value={x.id}>{x.position_name}</option>)}</select></label><label>Trạng thái<select value={f.status} onChange={e=>set('status',e.target.value)}><option value="open">Đang mở</option><option value="draft">Nháp</option><option value="paused">Tạm dừng</option></select></label></div>
    <div className="two-col"><label>Ngày mở<input type="date" value={f.open_date} onChange={e=>set('open_date',e.target.value)}/></label><label>Ngày đóng<input type="date" value={f.close_date} onChange={e=>set('close_date',e.target.value)}/></label></div>
    <label>Mô tả<textarea rows="4" maxLength="5000" value={f.description} onChange={e=>set('description',e.target.value)}/></label>
    <div className="modal-actions"><button type="button" className="btn" onClick={done} disabled={busy}>Hủy</button><button className="btn primary" disabled={busy}><Save size={16}/>{busy?'Đang lưu...':'Lưu tuyển dụng'}</button></div>
  </form>;
}
