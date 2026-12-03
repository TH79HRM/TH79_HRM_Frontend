import {useEffect,useState} from 'react';
import {RefreshCw,Search,CheckCircle2,AlertOctagon,TimerReset,Activity,ChevronRight} from 'lucide-react';
import {api} from '../lib/api';
import {Loading,PageHeader,StatCard,Badge,Modal,Empty} from '../components/ui';

export default function Onboarding(){
  const [d,setD]=useState(null);
  const [error,setError]=useState('');
  const [q,setQ]=useState('');
  const [selected,setSelected]=useState(null);
  const [busy,setBusy]=useState(false);

  const load=()=>api('/onboarding')
    .then(r=>{setError('');setD(r)})
    .catch(err=>setError(err.message||'Không thể tải dữ liệu onboarding.'));
  useEffect(()=>{load()},[]);
  if(error&&!d)return <section className="card" style={{padding:24}}><Empty title="Không thể tải onboarding" detail={error}/></section>;
  if(!d)return <Loading/>;

  const summary=d.summary||{};
  const totalCount=Number(summary.total||0);
  const completedCount=Number(summary.completed||0);
  const inProgressCount=Math.max(0,totalCount-completedCount);
  const blockedCount=Number(summary.blocked||0);
  const avgProgress=Number(summary.avg||0);

  const items=(d.items||[]).filter(x=>!q||`${x.employee?.full_name||''} ${x.employee?.employee_code||''} ${x.employee?.phone||''}`.toLowerCase().includes(q.toLowerCase()));
  const sync=async()=>{
    setBusy(true);
    try{await api('/onboarding/sync',{method:'POST'});await load();}
    finally{setBusy(false);}
  };

  return <>
    <PageHeader
      eyebrow="WORKFLOW AUTOMATION"
      title="Onboarding & hội nhập"
      subtitle="Theo dõi toàn bộ quy trình nhận việc từ hồ sơ, tài khoản, hợp đồng đến hướng dẫn hội nhập."
      actions={<button type="button" className="btn primary" onClick={sync} disabled={busy}><RefreshCw size={18} className={busy?'spin':''}/> Đồng bộ workflow</button>}
    />

    <div className="stats-grid four">
      <StatCard
        icon={Activity}
        label="Đang onboarding"
        value={inProgressCount}
        detail={totalCount?`Trên tổng ${totalCount} hồ sơ theo dõi`:'Chưa có hồ sơ hội nhập'}
      />
      <StatCard
        icon={CheckCircle2}
        label="Đã hoàn tất"
        value={completedCount}
        detail={totalCount?`${Math.round((completedCount/totalCount)*100)}% tổng quy trình hoàn tất`:'Chưa có hồ sơ hoàn tất'}
        tone="green"
      />
      <StatCard
        icon={AlertOctagon}
        label="Đang bị chặn"
        value={blockedCount}
        detail={blockedCount>0?'Cần tháo gỡ tác vụ bị chặn':'Không có hồ sơ bị chặn'}
        tone="red"
      />
      <StatCard
        icon={TimerReset}
        label="Tiến độ chung"
        value={`${avgProgress}%`}
        detail={`Trung bình ${totalCount} quy trình nhận việc`}
        tone="purple"
      />
    </div>

    <section className="card">
      <div className="card-head">
        <div>
          <h3>Pipeline hội nhập nhân sự</h3>
          <p>Ưu tiên hồ sơ đang bị chặn và gần tới hạn.</p>
        </div>
        <span className="count-pill">{items.length} hồ sơ</span>
      </div>
      <div className="filters compact">
        <label className="search-box">
          <Search size={18}/>
          <input value={q} onChange={e=>setQ(e.target.value)} placeholder="Tên, mã NV hoặc số điện thoại..."/>
        </label>
      </div>
      <div className="pipeline-list">
        {items.length?items.map(x=><button type="button" key={x.id} className="pipeline-row" onClick={()=>setSelected(x)}>
          <div className="person-cell">
            <span className="mini-avatar">{x.employee?.full_name?.[0]||'N'}</span>
            <span>
              <strong>{x.employee?.full_name||'Nhân viên'}</strong>
              <small>{x.employee?.employee_code||'—'} · {x.employee?.position_name||'—'} · {x.employee?.branch_name||'—'}</small>
            </span>
          </div>
          <div className="pipeline-progress">
            <div><span style={{width:`${x.progress}%`}}/></div>
            <small>{(x.tasks||[]).filter(t=>t.status==='done').length}/{(x.tasks||[]).length} việc · {x.progress}%</small>
          </div>
          <Badge value={x.blocked?'blocked':x.progress===100?'completed':'in_progress'}/>
          <div className="target">
            <small>Mục tiêu</small>
            <strong>{x.target_date?new Date(x.target_date).toLocaleDateString('vi-VN'):'—'}</strong>
          </div>
          <ChevronRight size={19}/>
        </button>):<Empty title="Chưa có hồ sơ phù hợp" detail="Thử đổi từ khóa tìm kiếm hoặc bấm Đồng bộ workflow."/>}
      </div>
    </section>

    <Modal open={Boolean(selected)} onClose={()=>setSelected(null)} title={selected?`Onboarding · ${selected.employee?.full_name||''}`:''} wide>
      <TaskEditor
        item={selected}
        reload={async()=>{
          await load();
          const fresh=(await api('/onboarding')).items.find(x=>x.id===selected.id);
          setSelected(fresh||null);
        }}
      />
    </Modal>
  </>;
}

function TaskEditor({item,reload}){
  if(!item)return null;
  const change=async(t,status)=>{
    await api(`/onboarding/task/${t.id}`,{method:'PUT',body:JSON.stringify({status})});
    await reload();
  };
  return <div className="task-list">
    {(item.tasks||[]).map(t=><div className="task-row" key={t.id}>
      <span className={`task-check ${t.status}`}><CheckCircle2 size={18}/></span>
      <div>
        <strong>{t.task_name}</strong>
        <small>{t.task_group} · {Number(t.is_required)===1?'Bắt buộc':'Tùy chọn'}</small>
      </div>
      <select value={t.status} onChange={e=>change(t,e.target.value)}>
        <option value="todo">Chưa làm</option>
        <option value="in_progress">Đang thực hiện</option>
        <option value="blocked">Bị chặn</option>
        <option value="done">Hoàn tất</option>
      </select>
    </div>)}
  </div>;
}
