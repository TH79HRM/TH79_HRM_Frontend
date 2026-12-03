import {CheckCircle2,TriangleAlert} from 'lucide-react';
import {statusLabel} from '../lib/format';

export function Loading({label='Đang tải dữ liệu...'}){
  return <div className="skeleton-page" role="status" aria-busy="true" aria-label={label}>
    <span className="sr-only">{label}</span>
    <div className="skeleton-header">
      <div className="skeleton-header-copy">
        <span className="skeleton-bar skeleton-eyebrow"/>
        <span className="skeleton-bar skeleton-title"/>
        <span className="skeleton-bar skeleton-subtitle"/>
      </div>
      <div className="skeleton-header-actions">
        <span className="skeleton-bar skeleton-btn"/>
        <span className="skeleton-bar skeleton-btn primary"/>
      </div>
    </div>
    <div className="skeleton-kpis">
      {[0,1,2,3].map(i=><div className="skeleton-kpi-card" key={i}>
        <span className="skeleton-bar skeleton-icon"/>
        <div className="skeleton-kpi-lines">
          <span className="skeleton-bar skeleton-label"/>
          <span className="skeleton-bar skeleton-value"/>
        </div>
      </div>)}
    </div>
    <div className="skeleton-card">
      <div className="skeleton-card-head">
        <span className="skeleton-bar skeleton-card-title"/>
        <span className="skeleton-bar skeleton-pill"/>
      </div>
      <div className="skeleton-rows">
        {[0,1,2,3,4].map(i=><div className="skeleton-row" key={i}>
          <span className="skeleton-bar skeleton-avatar"/>
          <div className="skeleton-row-main">
            <span className="skeleton-bar skeleton-line-lg"/>
            <span className="skeleton-bar skeleton-line-sm"/>
          </div>
          <span className="skeleton-bar skeleton-badge"/>
        </div>)}
      </div>
    </div>
  </div>;
}

export function PageHeader({title,subtitle,actions}){
  return <div className="page-heading page-header">
    <div>
      <h1>{title}</h1>
      {subtitle&&<p>{subtitle}</p>}
    </div>
    {actions&&<div className="page-actions">{actions}</div>}
  </div>;
}

export function StatCard({icon:Icon,label,value,detail,tone='blue',detailClass=''}){
  const normalized=tone==='purple'?'violet':tone==='orange'?'amber':tone;
  return <article className={`stat-card stat-card-${normalized}`}>
    <span className={`stat-icon ${normalized}`} aria-hidden="true">{Icon&&<Icon/>}</span>
    <div className="stat-content">
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      {detail?<span className={`stat-note ${detailClass}`}>{detail}</span>:null}
    </div>
  </article>;
}

export function Badge({value,tone}){
  const s=String(value||'');
  const lower=s.toLowerCase();
  const t=tone||(/danger|blocked|rejected|terminated|cancelled|canceled|locked/.test(lower)?'danger':/warning|probation|pending|todo|in_progress|ongoing|planned|expired|paused|processing/.test(lower)?'warning':/active|done|approved|completed|paid|confirmed|open/.test(lower)?'success':'neutral');
  return <span className={`badge ${t}`}>{statusLabel(s)}</span>;
}

export function Empty({title='Chưa có dữ liệu',detail='Không có bản ghi phù hợp với điều kiện hiện tại.'}){
  return <div className="empty"><strong>{title}</strong><span>{detail}</span></div>;
}

export function Modal({open,title,onClose,children,wide=false}){
  if(!open)return null;
  return <div className="modal-backdrop" onMouseDown={e=>e.target===e.currentTarget&&onClose()}>
    <div className={`modal ${wide?'wide':''}`}>
      <div className="modal-head"><h3>{title}</h3><button className="icon-button" type="button" onClick={onClose}>×</button></div>
      <div className="modal-body">{children}</div>
    </div>
  </div>;
}


export function Toast({message,tone='success',onClose}){
  if(!message)return null;
  return <div className={`app-toast ${tone==='error'?'error':''}`} role="status" aria-live="polite">
    {tone==='error'?<TriangleAlert/>:<CheckCircle2/>}
    <span>{message}</span>
    <button type="button" onClick={onClose} aria-label="Đóng thông báo">×</button>
  </div>;
}
