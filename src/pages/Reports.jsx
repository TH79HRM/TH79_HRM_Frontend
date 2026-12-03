import {useEffect,useState} from 'react';
import {Download,ArrowUpRight} from 'lucide-react';
import {api,apiUrl} from '../lib/api';
import {Loading,PageHeader,Empty} from '../components/ui';
import {employeeRouteId} from '../lib/format';
import {useNavigate} from 'react-router-dom';
export default function Reports(){
  const [d,setD]=useState(null),[error,setError]=useState(''),nav=useNavigate();
  useEffect(()=>{
    api('/analytics/reports')
      .then(r=>{setError('');setD(r)})
      .catch(err=>setError(err.message||'Không thể tải báo cáo nhân sự.'));
  },[]);
  if(error&&!d)return <section className="card" style={{padding:24}}><Empty title="Không thể tải báo cáo" detail={error}/></section>;
  if(!d)return <Loading/>;
  const exportList=()=>{window.location.href=apiUrl('/employees/export/csv')};
  const branches=d.byBranch||[];
  const positions=(d.byPosition||[]).slice(0,10);
  const totalByBranch=branches.reduce((s,x)=>s+(Number(x.count)||0),0);
  return <>
    <PageHeader eyebrow="BÁO CÁO" title="Báo cáo nhân sự" subtitle="Tổng hợp phân bổ nhân sự và các hồ sơ còn thiếu cần xử lý." actions={<button className="btn" onClick={exportList}><Download size={16}/> Xuất danh sách</button>}/>
    <div className="report-rank-grid">
      <section className="card rank-card" style={{minWidth:0,maxWidth:'100%'}}>
        <div className="card-head"><div><h3>Theo chi nhánh</h3><p>Phân bổ {totalByBranch} nhân sự hiện tại</p></div></div>
        <div className="rank-list">
          {branches.map((x,i)=>{
            const branchName=x.branch||'Chưa phân chi nhánh';
            return <div key={`${branchName}-${i}`}>
              <span className="rank-index">{i+1}</span>
              <strong style={{overflowWrap:'anywhere'}}>{branchName}{Number(x.probation)>0?<small className="block" style={{fontWeight:500,color:'var(--muted)'}}>{x.probation} thử việc</small>:null}</strong>
              <em style={{whiteSpace:'nowrap'}}>{x.count} người</em>
            </div>;
          })}
          {!branches.length&&<Empty title="Chưa có dữ liệu chi nhánh"/>}
        </div>
      </section>
      <section className="card rank-card" style={{minWidth:0,maxWidth:'100%'}}>
        <div className="card-head"><div><h3>Theo chức vụ</h3><p>Top 10 nhóm chức vụ</p></div></div>
        <div className="rank-list">
          {positions.map((x,i)=>{
            const posName=x.position||'Chưa phân chức vụ';
            return <div key={`${posName}-${i}`}>
              <span className="rank-index">{i+1}</span>
              <strong style={{overflowWrap:'anywhere'}}>{posName}</strong>
              <em style={{whiteSpace:'nowrap'}}>{x.count} người</em>
            </div>;
          })}
          {!positions.length&&<Empty title="Chưa có dữ liệu chức vụ"/>}
        </div>
      </section>
    </div>
    <section className="card missing-report-card" style={{minWidth:0,maxWidth:'100%'}}>
      <div className="card-head" style={{flexWrap:'wrap',gap:10}}><div><h3>Nhân sự còn thiếu hồ sơ</h3><p>Ưu tiên bổ sung checklist giấy tờ bắt buộc</p></div><button className="link-btn" onClick={()=>nav('/employees?doc=missing')}>Xem toàn bộ</button></div>
      <div className="table-wrap" style={{width:'100%',maxWidth:'100%',overflowX:'auto',WebkitOverflowScrolling:'touch'}}>
        <table style={{minWidth:540}}><thead><tr><th>Nhân viên</th><th>Mã nhân viên</th><th>Thiếu</th><th>Tổng hồ sơ</th><th></th></tr></thead><tbody>{(d.missing||[]).slice(0,12).map(x=>{const routeId=employeeRouteId(x)||x.id;return <tr key={x.id||routeId}><td><strong>{x.full_name}</strong></td><td>{x.employee_code}</td><td><span className="missing-pill">{x.missing_count} hồ sơ</span></td><td>{x.total_required}</td><td><button className="icon-button small" aria-label={`Xem hồ sơ ${x.full_name}`} onClick={()=>routeId&&nav(`/employees/${encodeURIComponent(routeId)}`)}><ArrowUpRight size={15}/></button></td></tr>})}</tbody></table>
        {!d.missing?.length&&<Empty title="Hồ sơ đã đầy đủ"/>}
      </div>
    </section>
  </>;
}
