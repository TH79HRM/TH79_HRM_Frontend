import {useEffect,useState} from 'react';
import {Users,UserPlus,CalendarClock,ShieldCheck,BrainCircuit,ScanSearch,ArrowRight} from 'lucide-react';
import {useNavigate} from 'react-router-dom';
import {api} from '../lib/api';
import {Loading,PageHeader,StatCard,Empty} from '../components/ui';
import {employeeRouteId} from '../lib/format';
import {AreaChart,Area,BarChart,Bar,PieChart,Pie,Cell,XAxis,YAxis,CartesianGrid,Tooltip,ResponsiveContainer,Legend} from 'recharts';

const pieColors=['#2c74ea','#6f5ce7','#22b58a','#f0a52b','#ea6279','#38a4c9'];

const ANOMALY_FIELD_LABELS={
  identity_number:'Số CCCD',
  social_insurance_number:'Số BHXH',
  bank_account_number:'Số tài khoản',
  contract_status_id:'Tình trạng hợp đồng',
  department_id:'Phòng ban',
  position_id:'Chức vụ',
  branch_id:'Chi nhánh',
  join_date:'Ngày nhận việc',
  date_of_birth:'Ngày sinh',
  employee_code:'Mã nhân viên',
  full_name:'Họ và tên',
  phone:'Số điện thoại',
  email:'Email',
  gender:'Giới tính'
};

const ANOMALY_FIELD_REGEX=new RegExp(`\\b(${Object.keys(ANOMALY_FIELD_LABELS).join('|')})\\b`,'gi');

function formatAnomalyText(text){
  if(!text)return '';
  return String(text).replace(ANOMALY_FIELD_REGEX,match=>ANOMALY_FIELD_LABELS[match.toLowerCase()]||match);
}

export default function Analytics(){
  const [d,setD]=useState(null);
  const [an,setAn]=useState(null);
  const [error,setError]=useState('');
  const nav=useNavigate();

  useEffect(()=>{
    api('/analytics')
      .then(r=>{setError('');setD(r)})
      .catch(err=>setError(err.message||'Không thể tải dữ liệu phân tích.'));
    api('/analytics/anomalies').then(setAn).catch(()=>{});
  },[]);

  if(error&&!d)return <section className="card" style={{padding:24}}><Empty title="Không thể tải People Analytics" detail={error}/></section>;
  if(!d)return <Loading/>;

  const anomalyItems=an?.items||[];

  return <>
    <PageHeader
      eyebrow="PEOPLE INTELLIGENCE"
      title="People Analytics"
      subtitle="Dashboard phân tích nhân sự, chất lượng dữ liệu và insight tự động từ dữ liệu nội bộ."
      actions={<>
        <button type="button" className="btn ghost" onClick={()=>document.getElementById('anomaly')?.scrollIntoView({behavior:'smooth'})}><ScanSearch size={18}/> Anomaly Center</button>
        <button type="button" className="btn primary" onClick={()=>nav('/reports')}>Báo cáo</button>
      </>}
    />

    <div className="stats-grid four">
      <StatCard
        icon={Users}
        label="Tổng nhân sự"
        value={d.total}
        detail={`Thử việc: ${d.probation||0} · ${d.branch?.length||0} chi nhánh`}
      />
      <StatCard
        icon={UserPlus}
        label="Nhận việc tháng này"
        value={d.joinedThisMonth}
        detail={d.joinedThisMonth?'Nhân sự mới trong tháng':'Chưa có nhân sự mới tháng này'}
        tone="green"
      />
      <StatCard
        icon={CalendarClock}
        label="HĐ hết hạn ≤30 ngày"
        value={d.expiring30}
        detail={d.expiring30?'Cần rà soát gia hạn hợp đồng':'Không có hợp đồng sắp hết hạn'}
        tone="orange"
      />
      <StatCard
        icon={ShieldCheck}
        label="Data Quality"
        value={`${d.dataQuality}/100`}
        detail={`Thông tin: ${d.quality?.core??0}% · Hồ sơ số: ${d.quality?.documents??0}%`}
        tone="purple"
      />
    </div>

    <section className="card ai-brief">
      <div className="ai-title">
        <span><BrainCircuit size={22}/></span>
        <div>
          <small>AI INSIGHT ENGINE · NỘI BỘ</small>
          <h3>Executive Brief</h3>
          <p>Tự phân tích quy tắc từ dữ liệu HRM hiện tại; không gửi dữ liệu cá nhân ra dịch vụ bên ngoài.</p>
        </div>
      </div>
      <div className="insight-grid">
        {(d.insights||[]).map((x,i)=><div key={i} className={`insight ${x.severity}`}>
          <span><BrainCircuit size={18}/></span>
          <div>
            <strong>{x.title}</strong>
            <p>{x.detail}</p>
          </div>
        </div>)}
      </div>
    </section>

    <div className="analytics-grid">
      <section className="card wide-chart">
        <div className="card-head"><div><h3>Biến động nhân sự 12 tháng</h3><p>Nhận việc và rời hệ thống theo tháng</p></div></div>
        <div className="chart-box">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={d.monthly}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="month"/>
              <YAxis allowDecimals={false}/>
              <Tooltip/>
              <Legend/>
              <Area type="monotone" dataKey="joined" name="Nhận việc" stroke="#2b72ea" fill="#2b72ea22" strokeWidth={3}/>
              <Area type="monotone" dataKey="left" name="Rời hệ thống" stroke="#ee6680" fill="#ee668011" strokeWidth={2}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card quality">
        <div className="card-head"><div><h3>Data Quality Score</h3><p>Mức độ đầy đủ của dữ liệu vận hành</p></div></div>
        <div className="quality-content">
          <div className="quality-ring" style={{'--score':`${d.dataQuality*3.6}deg`}}>
            <div className="quality-ring-center"><strong>{d.dataQuality}</strong><small>/100</small></div>
          </div>
          <div className="quality-bars">
            <Quality label="Thông tin cốt lõi" value={d.quality?.core??0}/>
            <Quality label="Có hồ sơ điện tử" value={d.quality?.documents??0}/>
            <Quality label="Có hợp đồng" value={d.quality?.contracts??0}/>
          </div>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3>Theo chi nhánh</h3><p>Cơ cấu nhân sự hoạt động</p></div></div>
        <div className="chart-box small">
          <ResponsiveContainer>
            <BarChart data={(d.branch||[]).slice(0,9)}>
              <CartesianGrid strokeDasharray="3 3" vertical={false}/>
              <XAxis dataKey="name" hide/>
              <YAxis allowDecimals={false}/>
              <Tooltip/>
              <Bar dataKey="value" name="Nhân sự" fill="#50a4df" radius={[6,6,0,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3>Theo phòng ban</h3><p>Top đơn vị theo nhân sự</p></div></div>
        <div className="chart-box small">
          <ResponsiveContainer>
            <BarChart layout="vertical" data={(d.department||[]).slice(0,7)}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false}/>
              <XAxis type="number" allowDecimals={false}/>
              <YAxis dataKey="name" type="category" width={95}/>
              <Tooltip/>
              <Bar dataKey="value" fill="#79bde8" radius={[0,6,6,0]}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><div><h3>Thâm niên</h3><p>Phân nhóm theo thời gian làm việc</p></div></div>
        <div className="chart-box small">
          <ResponsiveContainer>
            <PieChart>
              <Pie data={d.tenure} dataKey="value" nameKey="name" innerRadius={60} outerRadius={92} paddingAngle={2}>
                {(d.tenure||[]).map((_,i)=><Cell key={i} fill={pieColors[i%pieColors.length]}/>)}
              </Pie>
              <Tooltip/>
              <Legend/>
            </PieChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>

    <section className="card" id="anomaly">
      <div className="card-head">
        <div>
          <h3>Anomaly Center</h3>
          <p>Phát hiện trùng và thiếu dữ liệu cần kiểm tra</p>
        </div>
        <span className="count-pill">{anomalyItems.length}</span>
      </div>
      {anomalyItems.length?<div className="anomaly-grid">
        {anomalyItems.slice(0,12).map((x,i)=><button
          type="button"
          key={i}
          className={`anomaly-card ${x.severity}`}
          onClick={()=>{const rid=employeeRouteId(x.employees?.[0]);if(rid)nav(`/employees/${encodeURIComponent(rid)}`)}}
        >
          <span><ScanSearch size={20}/></span>
          <div>
            <strong>{formatAnomalyText(x.title)}</strong>
            <p>{formatAnomalyText(x.detail)}</p>
          </div>
          <ArrowRight size={17}/>
        </button>)}
      </div>:<Empty title="Không phát hiện bất thường" detail="Dữ liệu nhân sự hiện tại đồng bộ và đầy đủ."/>}
    </section>
  </>;
}

function Quality({label,value}){
  return <div className="quality-row">
    <div><span>{label}</span><strong>{value}%</strong></div>
    <div><span style={{width:`${value}%`}}/></div>
  </div>;
}
