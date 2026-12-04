import {useEffect,useState} from 'react';
import {Search,ArrowRight,LayoutDashboard,Users,Workflow,ChartNoAxesCombined,FileText,Settings,ScanFace,CalendarOff,Maximize2,WalletCards,UserRound} from 'lucide-react';
import {api} from '../lib/api';
import {useNavigate} from 'react-router-dom';
import {entityKey,employeeRouteId,initials} from '../lib/format';
import {useAuth} from '../hooks/useAuth';

const commands=[
  ['Dashboard','/',LayoutDashboard,'dashboard.view'],
  ['Hồ sơ nhân sự','/employees',Users,'employee.view'],
  ['Chấm công thông minh (Khuôn mặt / Thẻ / Vân tay)','/attendance',ScanFace,'attendance.view'],
  ['Máy chấm công Kiosk toàn màn hình','/kiosk',Maximize2,'attendance.view'],
  ['Nghỉ phép & Tăng ca (OT)','/leave',CalendarOff,'attendance.view'],
  ['Bảng lương & phiếu lương','/payroll',WalletCards,'payroll.view'],
  ['Onboarding & hội nhập','/onboarding',Workflow,'employee.view'],
  ['People Analytics','/analytics',ChartNoAxesCombined,'report.view'],
  ['Báo cáo','/reports',FileText,'report.view'],
  ['Hệ thống','/system',Settings,['organization.view','user.view','role.view','audit.view']],
  ['Cổng thông tin cá nhân','/me',UserRound,null]
];

export default function CommandPalette({open,onClose}){
  const [q,setQ]=useState('');
  const [people,setPeople]=useState([]);
  const nav=useNavigate();
  const {has}=useAuth();
  const canSearchEmployees=has('employee.view');

  useEffect(()=>{
    if(!open){setQ('');setPeople([]);return;}
    if(!canSearchEmployees){setPeople([]);return;}
    let active=true;
    const t=setTimeout(()=>{
      const cleanQ=q.replace(/--+|\/\*|\*\/|['";=]/g,' ').replace(/\s+/g,' ').trim();
      if(cleanQ.length>=2){
        api(`/employees?q=${encodeURIComponent(cleanQ)}&limit=6`)
          .then(r=>active&&setPeople(r.items||[]))
          .catch(()=>active&&setPeople([]));
      }else setPeople([]);
    },220);
    return()=>{active=false;clearTimeout(t)};
  },[q,open,canSearchEmployees]);

  if(!open)return null;
  const go=p=>{nav(p);onClose()};
  const canAccess=perm=>!perm||(Array.isArray(perm)?perm.some(p=>has(p)):has(perm));
  const allowedCommands=commands.filter(([, , , perm])=>canAccess(perm));
  const visibleCommands=allowedCommands.filter(([label])=>!q||label.toLowerCase().includes(q.toLowerCase()));

  return <div className="command-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}>
    <div className="command-box" role="dialog" aria-modal="true" aria-label="Tìm kiếm nhanh">
      <div className="command-input"><Search size={22}/><input autoFocus value={q} onChange={e=>setQ(e.target.value)} placeholder={canSearchEmployees?'Tìm nhân viên hoặc nhập chức năng...':'Nhập chức năng để điều hướng nhanh...'}/><kbd>ESC</kbd></div>
      <div className="command-scroll">
        {canSearchEmployees&&people.length>0&&<>
          <div className="command-section">NHÂN VIÊN</div>
          {people.map((p,i)=>{
            const id=employeeRouteId(p);
            return <button key={entityKey(p,`cmd-person-${i}`)} disabled={!id} onClick={()=>id&&go(`/employees/${encodeURIComponent(id)}`)}>
              <span className="mini-avatar">{initials(p.full_name)}</span>
              <span><strong>{p.full_name}</strong><small>{p.employee_code} · {p.position_name||'Chưa có chức vụ'} · {p.branch_name||'Chưa có chi nhánh'}</small></span>
              <ArrowRight size={17}/>
            </button>;
          })}
        </>}
        <div className="command-section">ĐIỀU HƯỚNG NHANH</div>
        {visibleCommands.map(([label,path,Icon])=><button key={path} onClick={()=>go(path)}><span className="cmd-icon"><Icon size={18}/></span><strong>{label}</strong><ArrowRight size={17}/></button>)}
      </div>
    </div>
  </div>;
}
