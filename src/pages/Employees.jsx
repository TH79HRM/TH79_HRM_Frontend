import {useEffect,useRef,useState} from 'react';
import {Link,useNavigate,useSearchParams} from 'react-router-dom';
import {Plus,Search,Upload,Download,FileSpreadsheet,Eye,Pencil,FolderOpen,Trash2,AlertTriangle,UsersRound,MoreHorizontal,ChevronDown} from 'lucide-react';
import {api,qs} from '../lib/api';
import {Loading,PageHeader,Badge,Empty,Modal,Toast} from '../components/ui';
import {useAuth} from '../hooks/useAuth';
import {entityId,entityKey,employeeRouteId} from '../lib/format';

export default function Employees(){
  const {has,user}=useAuth();
  const nav=useNavigate();
  const [params]=useSearchParams();
  const [look,setLook]=useState(null);
  const [data,setData]=useState(null);
  const [error,setError]=useState('');
  const [reload,setReload]=useState(0);
  const [selected,setSelected]=useState(()=>new Set());
  const [deleteDialog,setDeleteDialog]=useState(null);
  const [deleteText,setDeleteText]=useState('');
  const [busyDelete,setBusyDelete]=useState(false);
  const [toast,setToast]=useState(null);
  const [menuOpen,setMenuOpen]=useState(false);
  const menuRef=useRef(null);
  const [f,setF]=useState({
    q:params.get('q')||'',status:params.get('status')||'',branch_id:params.get('branch_id')||'',department_id:params.get('department_id')||'',position_id:params.get('position_id')||'',doc:params.get('doc')||'',page:1,limit:20
  });

  useEffect(()=>{let active=true;api('/employees/lookups').then(r=>active&&setLook(r)).catch(e=>active&&setError(e.message));return()=>{active=false}},[]);
  useEffect(()=>{
    let active=true;
    const ctrl=new AbortController();
    const cleanQ=String(f.q||'').replace(/--+|\/\*|\*\/|['";=]/g,' ').replace(/\s+/g,' ').trim();
    const t=setTimeout(()=>api('/employees'+qs({...f,q:cleanQ}),{signal:ctrl.signal}).then(r=>{if(active){setData(r);setError('');setSelected(new Set())}}).catch(e=>{if(active&&e.name!=='AbortError')setError(e.message)}),160);
    return()=>{active=false;ctrl.abort();clearTimeout(t)};
  },[f,reload]);
  useEffect(()=>{if(!toast)return;const t=setTimeout(()=>setToast(null),3600);return()=>clearTimeout(t)},[toast]);
  useEffect(()=>{
    if(!menuOpen)return;
    const onDown=e=>{if(menuRef.current&&!menuRef.current.contains(e.target))setMenuOpen(false)};
    const onKey=e=>{if(e.key==='Escape')setMenuOpen(false)};
    document.addEventListener('mousedown',onDown);
    document.addEventListener('keydown',onKey);
    return()=>{document.removeEventListener('mousedown',onDown);document.removeEventListener('keydown',onKey)};
  },[menuOpen]);

  const notify=(message,tone='success')=>setToast({message,tone,key:Date.now()});
  const downloadBlob=async(path,name)=>{try{const blob=await api(path);const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href)}catch(e){setError(e.message);notify(e.message,'error')}};
  if(!data||!look)return <Loading/>;

  const rows=data.items||[];
  const visibleIds=rows.map(entityId).filter(Boolean).map(String);
  const allVisible=visibleIds.length>0&&visibleIds.every(id=>selected.has(id));
  const openEmployee=row=>{const id=employeeRouteId(row);if(!id){setError(`Hồ sơ ${row?.full_name||''} chưa có định danh hợp lệ.`);return}nav(`/employees/${encodeURIComponent(id)}`)};
  const options=(rows,label,prefix)=>(rows||[]).map((x,i)=>{const id=entityId(x);return <option key={entityKey(x,`${prefix}-${i}`)} value={id||''}>{x[label]}</option>});
  const toggleAll=()=>setSelected(prev=>{const next=new Set(prev);if(allVisible)visibleIds.forEach(id=>next.delete(id));else visibleIds.forEach(id=>next.add(id));return next});
  const toggle=id=>setSelected(prev=>{const next=new Set(prev);const key=String(id);next.has(key)?next.delete(key):next.add(key);return next});

  const performDelete=async()=>{
    if(!deleteDialog)return;
    setBusyDelete(true);
    try{
      if(deleteDialog.mode==='single'){
        await api(`/employees/${encodeURIComponent(deleteDialog.id)}`,{method:'DELETE'});
      }else if(deleteDialog.mode==='bulk'){
        await api('/employees/bulk-delete',{method:'POST',body:JSON.stringify({ids:[...selected]})});
      }else if(deleteDialog.mode==='all'){
        await api('/employees/delete-all',{method:'POST',body:JSON.stringify({confirmation:deleteText})});
      }
      const message=deleteDialog.mode==='all'?'Đã xóa mềm toàn bộ nhân sự.':deleteDialog.mode==='bulk'?`Đã xóa mềm ${selected.size} nhân viên.`:`Đã xóa mềm hồ sơ ${deleteDialog.name||''}.`;
      notify(message);setDeleteDialog(null);setDeleteText('');setSelected(new Set());setReload(x=>x+1);
    }catch(e){notify(e.message||'Không thể xóa nhân viên.','error')}finally{setBusyDelete(false)}
  };

  return <>
    {toast&&<Toast key={toast.key} message={toast.message} tone={toast.tone} onClose={()=>setToast(null)}/>}    
    <PageHeader eyebrow="NHÂN SỰ" title="Danh sách nhân sự" subtitle="Quản lý hồ sơ, ngày nhận việc, hợp đồng thử việc và giấy tờ nhân viên." actions={<>
      <div ref={menuRef} className="emp-more-menu" style={{position:'relative',gridColumn:'1 / -1'}}>
        <button
          type="button"
          className="btn ghost"
          style={{width:'100%',whiteSpace:'nowrap'}}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={()=>setMenuOpen(o=>!o)}
        >
          <MoreHorizontal size={16}/> Thao tác khác <ChevronDown size={15}/>
        </button>
        {menuOpen&&<div
          role="menu"
          style={{
            position:'absolute',right:0,top:'calc(100% + 6px)',minWidth:224,maxWidth:'calc(100vw - 24px)',
            background:'var(--surface)',border:'1px solid var(--border)',borderRadius:12,padding:6,
            boxShadow:'0 16px 40px rgba(15,23,42,.14)',zIndex:50,display:'flex',flexDirection:'column',gap:2
          }}
        >
          <button
            type="button"
            role="menuitem"
            style={{display:'flex',alignItems:'center',gap:10,width:'100%',minHeight:40,padding:'0 12px',border:0,borderRadius:8,background:'transparent',color:'var(--text)',fontSize:13.5,fontWeight:600,textAlign:'left',whiteSpace:'nowrap'}}
            onMouseEnter={e=>{e.currentTarget.style.background='var(--surface2)'}}
            onMouseLeave={e=>{e.currentTarget.style.background='transparent'}}
            onClick={()=>{setMenuOpen(false);downloadBlob('/employees/export/csv','TH79_NhanSu.csv')}}
          >
            <Download size={16}/> Xuất CSV
          </button>
          {has('employee.import')&&<button
            type="button"
            role="menuitem"
            style={{display:'flex',alignItems:'center',gap:10,width:'100%',minHeight:40,padding:'0 12px',border:0,borderRadius:8,background:'transparent',color:'var(--text)',fontSize:13.5,fontWeight:600,textAlign:'left',whiteSpace:'nowrap'}}
            onMouseEnter={e=>{e.currentTarget.style.background='var(--surface2)'}}
            onMouseLeave={e=>{e.currentTarget.style.background='transparent'}}
            onClick={()=>{setMenuOpen(false);downloadBlob('/employees/import/template','TH79_Mau_NhanSu.xlsx')}}
          >
            <FileSpreadsheet size={16}/> Tải mẫu Excel
          </button>}
          {has('employee.import')&&<Link
            role="menuitem"
            to="/employees/import"
            style={{display:'flex',alignItems:'center',gap:10,width:'100%',minHeight:40,padding:'0 12px',borderRadius:8,color:'#12855e',fontSize:13.5,fontWeight:600,whiteSpace:'nowrap'}}
            onMouseEnter={e=>{e.currentTarget.style.background='var(--surface2)'}}
            onMouseLeave={e=>{e.currentTarget.style.background='transparent'}}
            onClick={()=>setMenuOpen(false)}
          >
            <Upload size={16}/> Cập nhật bằng Excel
          </Link>}
          {has('employee.delete')&&user?.isSuperAdmin&&<>
            <div style={{height:1,background:'var(--border)',margin:'4px 6px'}}/>
            <button
              type="button"
              role="menuitem"
              style={{display:'flex',alignItems:'center',gap:10,width:'100%',minHeight:40,padding:'0 12px',border:0,borderRadius:8,background:'transparent',color:'#d74358',fontSize:13.5,fontWeight:600,textAlign:'left',whiteSpace:'nowrap'}}
              onMouseEnter={e=>{e.currentTarget.style.background='#fff5f6'}}
              onMouseLeave={e=>{e.currentTarget.style.background='transparent'}}
              onClick={()=>{setMenuOpen(false);setDeleteText('');setDeleteDialog({mode:'all'})}}
            >
              <Trash2 size={16}/> Xóa tất cả
            </button>
          </>}
        </div>}
      </div>
      {has('employee.create')&&<Link className="btn primary" style={{whiteSpace:'nowrap'}} to="/employees/new"><Plus size={16}/> Thêm nhân viên mới</Link>}
    </>}/>

    {error&&<div className="form-error" style={{marginBottom:16}}>{error}</div>}

    <section className="card employee-directory-card">
      <div className="employee-filter-stack">
        <div className="employee-search-row">
          <label className="search-box employee-search-wide">
            <Search/>
            <input value={f.q} onChange={e=>setF({...f,q:e.target.value,page:1})} placeholder="Tìm nhanh theo tên nhân viên, mã NV, CCCD, số điện thoại..."/>
          </label>
          <div className="employee-quick-pills status-tabs filter-tabs" role="group" aria-label="Lọc nhanh trạng thái" style={{maxWidth:'100%',flexWrap:'nowrap',overflowX:'auto'}}>
            {[
              ['','Tất cả'],
              ['active','Chính thức'],
              ['probation','Thử việc'],
              ['on_leave','Nghỉ phép']
            ].map(([val,lbl])=><button
              key={val||'all'}
              type="button"
              className={`emp-pill ${f.status===val?'active':''}`}
              style={{whiteSpace:'nowrap',flexShrink:0,minHeight:32,display:'inline-flex',alignItems:'center'}}
              onClick={()=>setF({...f,status:val,page:1})}
            >{lbl}</button>)}
          </div>
          {(f.q||f.branch_id||f.department_id||f.position_id||f.status||f.doc)&&<button
            type="button"
            className="btn ghost small"
            style={{minHeight:40,whiteSpace:'nowrap'}}
            onClick={()=>setF({q:'',status:'',branch_id:'',department_id:'',position_id:'',doc:'',page:1,limit:20})}
          >Xóa lọc</button>}
        </div>
        <div className="employee-filter-selects">
          <select value={f.branch_id} onChange={e=>setF({...f,branch_id:e.target.value,page:1})}><option value="">Tất cả chi nhánh</option>{options(look.branches,'branch_name','branch')}</select>
          <select value={f.department_id} onChange={e=>setF({...f,department_id:e.target.value,page:1})}><option value="">Tất cả phòng ban</option>{options(look.departments,'department_name','department')}</select>
          <select value={f.position_id} onChange={e=>setF({...f,position_id:e.target.value,page:1})}><option value="">Tất cả chức vụ</option>{options(look.positions,'position_name','position')}</select>
          <select value={f.doc} onChange={e=>setF({...f,doc:e.target.value,page:1})}><option value="">Tình trạng hồ sơ</option><option value="missing">Còn thiếu hồ sơ số</option><option value="complete">Đã đủ hồ sơ số</option></select>
        </div>
      </div>

      <div className="card-head employee-table-head"><div><h3>Nhân viên</h3><p>{data.total} hồ sơ phù hợp</p></div></div>

      {has('employee.delete')&&selected.size>0&&<div className="bulk-action-bar"><span><UsersRound/> Đã chọn <strong>{selected.size}</strong> nhân viên</span><div><button type="button" className="btn ghost small" onClick={()=>setSelected(new Set())}>Bỏ chọn</button><button type="button" className="btn danger small" onClick={()=>setDeleteDialog({mode:'bulk'})}><Trash2/> Xóa đã chọn</button></div></div>}

      <div className="table-wrap">
        <table className="employee-table employee-table-selectable">
          <thead><tr>{has('employee.delete')&&<th className="select-col"><input type="checkbox" checked={allVisible} onChange={toggleAll} aria-label="Chọn tất cả trang hiện tại"/></th>}<th>Nhân viên</th><th>Đơn vị &amp; Chức vụ</th><th>Ngày nhận việc</th><th>Liên hệ</th><th>Hồ sơ</th><th>Trạng thái</th><th className="actions-col"></th></tr></thead>
          <tbody>{rows.map((e,i)=>{const id=entityId(e);const routeId=employeeRouteId(e);return <tr key={entityKey(e,`employee-${i}`)} className={selected.has(String(id))?'row-selected':''}>
            {has('employee.delete')&&<td className="select-col"><input type="checkbox" checked={selected.has(String(id))} onChange={()=>id&&toggle(id)} aria-label={`Chọn ${e.full_name}`}/></td>}
            <td><button className="person-cell person-link" onClick={()=>openEmployee(e)}><span className="mini-avatar">{initials(e.full_name)}</span><span><strong>{e.full_name}</strong><small>{e.employee_code}</small></span></button></td>
            <td><strong className="cell-main">{e.position_name||'Chưa có chức vụ'}</strong><small className="block">{[e.branch_name,e.department_name].filter(Boolean).join(' · ')||'Chưa phân đơn vị'}</small></td>
            <td><strong className="cell-main">{fmtDate(e.join_date)}</strong>{e.employment_status==='probation'&&e.probation_end_date&&<small className="block">Hết thử việc: {fmtDate(e.probation_end_date)}</small>}</td>
            <td><strong className="cell-main">{e.phone||'Chưa có SĐT'}</strong><small className="block">{e.email||'Chưa có email'}</small></td>
            <td><span className="doc-count"><FolderOpen/> {e.document_completed||0}/{e.document_total||0}</span></td><td><Badge value={e.employment_status}/></td>
            <td><div className="row-actions"><button className="icon-button small" title="Xem hồ sơ" onClick={()=>openEmployee(e)}><Eye/></button>{has('employee.update')&&<button className="icon-button small" title="Chỉnh sửa" onClick={()=>routeId&&nav(`/employees/${encodeURIComponent(routeId)}/edit`)}><Pencil/></button>}{has('employee.delete')&&<button className="icon-button small danger-icon" title="Xóa nhân viên" onClick={()=>id&&setDeleteDialog({mode:'single',id,name:e.full_name})}><Trash2/></button>}</div></td>
          </tr>})}</tbody>
        </table>
        {!rows.length&&<Empty/>}
      </div>

      <div className="pagination"><span>Trang {data.page}/{Math.max(1,data.pages)} · {data.total} kết quả</span><div><button disabled={data.page<=1} onClick={()=>setF({...f,page:f.page-1})}>‹</button><button disabled={data.page>=data.pages} onClick={()=>setF({...f,page:f.page+1})}>›</button></div></div>
    </section>

    <Modal open={Boolean(deleteDialog)} onClose={()=>!busyDelete&&setDeleteDialog(null)} title={deleteDialog?.mode==='all'?'Xóa toàn bộ nhân sự':deleteDialog?.mode==='bulk'?'Xóa nhân sự đã chọn':'Xóa hồ sơ nhân viên'}>
      <div className="delete-employees-dialog">
        <div className="danger-confirm-icon"><AlertTriangle/></div>
        <div><strong>{deleteDialog?.mode==='all'?'Thao tác ảnh hưởng toàn bộ danh sách nhân sự':deleteDialog?.mode==='bulk'?`Bạn đang xóa ${selected.size} nhân viên`:deleteDialog?.name}</strong><p>Hệ thống thực hiện <b>xóa mềm</b>: hồ sơ, file Cloudinary, hợp đồng và lịch sử không bị xóa vật lý để phục vụ đối soát/khôi phục.</p></div>
        {deleteDialog?.mode==='all'&&<label className="confirm-phrase">Nhập <b>XOA TAT CA NHAN SU</b> để xác nhận<input value={deleteText} onChange={e=>setDeleteText(e.target.value)} placeholder="XOA TAT CA NHAN SU"/></label>}
        <div className="modal-actions"><button className="btn ghost" onClick={()=>setDeleteDialog(null)} disabled={busyDelete}>Hủy</button><button className="btn danger" onClick={performDelete} disabled={busyDelete||(deleteDialog?.mode==='all'&&deleteText.trim().toUpperCase()!=='XOA TAT CA NHAN SU')}><Trash2/> {busyDelete?'Đang xóa...':'Xác nhận xóa'}</button></div>
      </div>
    </Modal>
  </>;
}

function fmtDate(v){if(!v)return '—';const d=new Date(v);return Number.isNaN(d.getTime())?'—':d.toLocaleDateString('vi-VN')}
function initials(name=''){return name.trim().split(/\s+/).slice(-2).map(x=>x[0]).join('').toUpperCase()||'NV'}
