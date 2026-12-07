import {useEffect,useMemo,useState} from 'react';
import {
  Building2,Users,ShieldCheck,History,Plus,ArrowUpRight,Edit3,Trash2,
  Search,UserRound,AlertTriangle,Save,KeyRound,X,UploadCloud,Download,Copy,CheckCircle2,
  Eye,EyeOff,RefreshCw
} from 'lucide-react';
import {api} from '../lib/api';
import {Empty,Loading,PageHeader,Modal} from '../components/ui';
import {resolveAccountTypeLabel} from '../lib/format';
import {useAuth} from '../hooks/useAuth';
import {useNavigate,useSearchParams} from 'react-router-dom';

function generateClientInitialPassword(length=12){
  const charset='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#';
  const upper='ABCDEFGHJKLMNPQRSTUVWXYZ',lower='abcdefghijkmnpqrstuvwxyz',digits='23456789';
  const buf=new Uint32Array(length+4);
  if(window.crypto?.getRandomValues)window.crypto.getRandomValues(buf);
  else for(let i=0;i<buf.length;i++)buf[i]=Math.floor(Math.random()*1e9);
  const chars=[];
  for(let i=0;i<length;i++)chars.push(charset[buf[i]%charset.length]);
  chars[0]=upper[buf[length]%upper.length];
  chars[1]=lower[buf[length+1]%lower.length];
  chars[2]=digits[buf[length+2]%digits.length];
  return chars.join('');
}

export default function System(){
  const {has,user}=useAuth();
  const nav=useNavigate();
  const [searchParams]=useSearchParams();
  const [org,setOrg]=useState(null),[users,setUsers]=useState(null),[roles,setRoles]=useState(null),[activity,setActivity]=useState(null),[settings,setSettings]=useState(null);
  const [tab,setTab]=useState(searchParams.get('tab')||'overview'),[open,setOpen]=useState(null),[feedback,setFeedback]=useState(null),[error,setError]=useState('');

  useEffect(()=>{
    const qTab=searchParams.get('tab');
    setTab(qTab||'overview');
  },[searchParams]);

  const load=()=>{
    setError('');
    const tasks=[];
    if(has('organization.view'))tasks.push(api('/system/organization').then(setOrg));
    if(has('user.view'))tasks.push(api('/system/users').then(setUsers));
    if(has('role.view'))tasks.push(api('/system/roles').then(setRoles));
    if(has('audit.view'))tasks.push(api('/activity?limit=10').then(setActivity));
    if(has('system.manage')||has('user.view')||has('role.view')||has('organization.view'))tasks.push(api('/system/settings').then(setSettings));
    if(!tasks.length){
      setError('Tài khoản chưa được cấp quyền truy cập cấu hình hệ thống.');
      return;
    }
    Promise.allSettled(tasks).then(results=>{
      if(results.every(r=>r.status==='rejected')){
        setError(results[0]?.reason?.message||'Không thể tải cấu hình hệ thống.');
      }
    });
  };

  useEffect(()=>{load()},[]);
  useEffect(()=>{
    if(!feedback)return;
    const t=setTimeout(()=>setFeedback(null),3500);
    return()=>clearTimeout(t);
  },[feedback]);

  const done=(message)=>{
    setOpen(null);
    setFeedback({type:'success',message:message||'Đã cập nhật dữ liệu.'});
    load();
  };

  if(error&&!org&&!users&&!roles&&!activity)return <section className="card" style={{padding:24}}><Empty title="Không thể tải hệ thống" detail={error}/></section>;
  if(!org&&!users&&!roles&&!activity)return <Loading/>;

  return <>
    <PageHeader title="Cấu hình & phân quyền" subtitle="Quản lý cơ cấu tổ chức, tài khoản đăng nhập, vai trò và lịch sử thao tác."/>

    {feedback&&<div className={`system-feedback ${feedback.type||'success'}`}><span>{feedback.message}</span><button onClick={()=>setFeedback(null)} aria-label="Đóng"><X/></button></div>}

    <div className="system-cards system-overview-cards" style={{alignItems:'stretch'}}>
      {org&&<button type="button" className={tab==='org'?'active':''} style={{position:'relative',alignItems:'flex-start',paddingRight:44}} onClick={()=>setTab('org')}>
        <span className="stat-icon blue" style={{flexShrink:0}}><Building2/></span>
        <span style={{flex:1,minWidth:0}}><strong>Cơ cấu tổ chức</strong><small>Chi nhánh, phòng ban và chức vụ.<br/>{org.branches.length} chi nhánh · {org.departments.length} phòng ban · {org.positions.length} chức vụ</small></span>
        <span aria-hidden="true" style={{position:'absolute',top:14,right:14,width:24,height:24,display:'grid',placeItems:'center',color:'var(--muted)'}}><ArrowUpRight size={16}/></span>
      </button>}
      {users&&<button type="button" className={tab==='users'?'active':''} style={{position:'relative',alignItems:'flex-start',paddingRight:44}} onClick={()=>setTab('users')}>
        <span className="stat-icon purple" style={{flexShrink:0}}><Users/></span>
        <span style={{flex:1,minWidth:0}}><strong>Tài khoản đăng nhập</strong><small>Tạo, sửa, khóa, liên kết nhân viên và cấp quyền.<br/>{users.items.length} tài khoản đang quản lý</small></span>
        <span aria-hidden="true" style={{position:'absolute',top:14,right:14,width:24,height:24,display:'grid',placeItems:'center',color:'var(--muted)'}}><ArrowUpRight size={16}/></span>
      </button>}
      {roles&&<button type="button" className={tab==='roles'?'active':''} style={{position:'relative',alignItems:'flex-start',paddingRight:44}} onClick={()=>setTab('roles')}>
        <span className="stat-icon green" style={{flexShrink:0}}><ShieldCheck/></span>
        <span style={{flex:1,minWidth:0}}><strong>Vai trò & phân quyền</strong><small>Phân quyền chi tiết theo từng module.<br/>{roles.roles.length} vai trò trong hệ thống</small></span>
        <span aria-hidden="true" style={{position:'absolute',top:14,right:14,width:24,height:24,display:'grid',placeItems:'center',color:'var(--muted)'}}><ArrowUpRight size={16}/></span>
      </button>}
      {has('audit.view')&&<button type="button" style={{position:'relative',alignItems:'flex-start',paddingRight:44}} onClick={()=>nav('/activity')}>
        <span className="stat-icon amber" style={{flexShrink:0}}><History/></span>
        <span style={{flex:1,minWidth:0}}><strong>Lịch sử hoạt động</strong><small>Kiểm soát đăng nhập và dữ liệu đã chỉnh sửa.<br/>Audit log & phiên truy cập</small></span>
        <span aria-hidden="true" style={{position:'absolute',top:14,right:14,width:24,height:24,display:'grid',placeItems:'center',color:'var(--muted)'}}><ArrowUpRight size={16}/></span>
      </button>}
    </div>

    {tab==='overview'&&<>
      <SystemOverview users={users} activity={activity} onUsers={()=>setTab('users')} onActivity={()=>nav('/activity')}/>
      {settings&&<SecuritySettingsCard settings={settings} canManage={has('system.manage')||has('user.manage')} onSaved={nextDays=>{setSettings({resigned_payslip_view_days:nextDays});setFeedback({type:'success',message:`Đã cập nhật cấu hình xem phiếu lương sau nghỉ việc (${nextDays} ngày).`});}}/>}
    </>}
    {tab==='org'&&org&&<Organization org={org} canManage={has('organization.manage')} open={setOpen}/>} 
    {tab==='users'&&users&&<>
      <UsersTable data={users} canManage={has('user.manage')} currentUser={user} open={setOpen}/>
      {settings&&<SecuritySettingsCard settings={settings} canManage={has('system.manage')||has('user.manage')} onSaved={nextDays=>{setSettings({resigned_payslip_view_days:nextDays});setFeedback({type:'success',message:`Đã cập nhật cấu hình xem phiếu lương sau nghỉ việc (${nextDays} ngày).`});}}/>}
    </>}
    {tab==='roles'&&roles&&<RolesTable data={roles} canManage={has('role.manage')} open={setOpen}/>} 

    <Modal open={Boolean(open)} onClose={()=>setOpen(null)} title={open?.title||''} wide={['user','user-created','user-import','bulk-result','reset-password','reset-result'].includes(open?.kind)}>
      {open?.kind==='org'&&<OrgForm type={open.type} initial={open.item||null} done={()=>done(open.item?'Đã cập nhật cơ cấu tổ chức.':'Đã thêm mới cơ cấu tổ chức.')}/>} 
      {open?.kind==='delete-org'&&<DeleteOrgConfirm type={open.type} item={open.item} label={open.label} done={()=>done(`Đã xóa ${open.label.toLowerCase()} thành công.`)} cancel={()=>setOpen(null)}/>} 
      {open?.kind==='user'&&<UserForm roles={roles?.roles||[]} initial={open.user||null} canSetSuperAdmin={Boolean(user?.isSuperAdmin||Number(user?.is_super_admin)===1)} onCreated={created=>{load();setOpen({kind:'user-created',title:'Tài khoản đã được tạo',credentials:[created]})}} done={done}/>} 
      {open?.kind==='user-created'&&<TemporaryCredentials credentials={open.credentials||[]} close={()=>setOpen(null)}/>}
      {open?.kind==='user-import'&&<UserBulkImportForm onComplete={created=>{load();setOpen({kind:'bulk-result',title:'Tài khoản đã được tạo',credentials:created})}}/>}
      {open?.kind==='bulk-result'&&<TemporaryCredentials credentials={open.credentials||[]} close={()=>setOpen(null)}/>}
      {open?.kind==='reset-password'&&<ResetUserPasswordForm user={open.user} onComplete={credential=>{load();setOpen({kind:'reset-result',title:'Đã đặt lại mật khẩu',credentials:[credential]})}}/>}
      {open?.kind==='reset-result'&&<TemporaryCredentials credentials={open.credentials||[]} close={()=>setOpen(null)}/>}
      {open?.kind==='delete-user'&&<DeleteUserConfirm user={open.user} done={done} cancel={()=>setOpen(null)}/>} 
      {open?.kind==='role'&&<RoleForm permissions={roles?.permissions||[]} done={()=>done('Đã lưu vai trò và phân quyền.')}/>} 
    </Modal>
  </>;
}

function SystemOverview({users,activity,onUsers,onActivity}){
  const recentUsers=(users?.items||[]).slice(0,8);
  const recentActivities=(activity?.items||[]).slice(0,10);
  return <div className="system-overview-grid" style={{alignItems:'stretch'}}>
    <section className="card recent-accounts" style={{display:'flex',flexDirection:'column',minHeight:420,height:'100%'}}>
      <div className="card-head">
        <div><h3>Tài khoản gần đây</h3><p>Hoạt động đăng nhập mới nhất</p></div>
        {users&&<button type="button" className="link-btn" onClick={onUsers}>Quản lý</button>}
      </div>
      <div className="table-wrap" style={{flex:1,maxHeight:440,overflowY:'auto',overflowX:'auto'}}>
        {recentUsers.length?<table className="recent-accounts-table" style={{minWidth:0,width:'100%'}}>
          <thead><tr><th>Tài khoản</th><th>Nhân viên</th><th>Đăng nhập gần nhất</th></tr></thead>
          <tbody>{recentUsers.map((u,i)=>{
            const accType=u.account_type||resolveAccountTypeLabel(u);
            return <tr key={u.manage_id??u.id??u.username??i}>
              <td><strong>{u.username}</strong> <span className={`badge ${accType==='Nhân viên'?'neutral':'info'}`} style={{fontSize:10.5}}>{accType}</span><small className="block">{u.email||'Chưa có email'}</small></td>
              <td>{u.employee_name||'Không liên kết'}</td>
              <td>{u.last_login_at?new Date(u.last_login_at).toLocaleString('vi-VN'):'—'}{u.must_change_password?<small className="block" style={{color:'#b45309'}}>Chưa đổi MK ban đầu</small>:null}</td>
            </tr>;
          })}</tbody>
        </table>:<div className="empty"><strong>Chưa có tài khoản</strong><span>Danh sách tài khoản đăng nhập sẽ hiển thị tại đây.</span></div>}
      </div>
    </section>
    <section className="card recent-activity" style={{display:'flex',flexDirection:'column',minHeight:420,height:'100%'}}>
      <div className="card-head">
        <div><h3>Hoạt động mới nhất</h3><p>{recentActivities.length?`${recentActivities.length} thao tác gần đây`:'Nhật ký thao tác hệ thống'}</p></div>
        {activity&&<button type="button" className="link-btn" onClick={onActivity}>Xem tất cả</button>}
      </div>
      <div className="recent-activity-list" style={{flex:1,maxHeight:440,overflowY:'auto'}}>
        {recentActivities.length?recentActivities.map((x,i)=><div key={x.id??`${x.created_at}-${i}`}>
          <span className="activity-mini-icon"><History/></span>
          <span>
            <strong>{x.description||`${x.module} · ${x.action}`}</strong>
            <small>{x.user_name||'Hệ thống'} · {x.created_at?new Date(x.created_at).toLocaleString('vi-VN'):'—'}</small>
          </span>
        </div>):<div className="empty"><strong>Chưa có hoạt động</strong><span>Nhật ký thao tác mới nhất sẽ hiển thị tại đây.</span></div>}
      </div>
    </section>
  </div>;
}

function Organization({org,canManage,open}){
  const groups=[
    {key:'branches',title:'Chi nhánh',nameKey:'branch_name',codeKey:'branch_code'},
    {key:'departments',title:'Phòng ban',nameKey:'department_name',codeKey:'department_code'},
    {key:'positions',title:'Chức vụ',nameKey:'position_name',codeKey:'position_code'}
  ];
  return <div className="org-grid">{groups.map(group=><section className="card org-management-card" key={group.key}>
    <div className="card-head"><div><h3>{group.title}</h3><p>{org[group.key].length} mục</p></div>{canManage&&<button className="btn small ghost" onClick={()=>open({kind:'org',type:group.key,title:`Thêm ${group.title}`})}><Plus/> Thêm</button>}</div>
    <div className="simple-list org-manage-list">{org[group.key].map((x,i)=>{
      const target=x.manage_id??x._id??x.id;
      return <div key={target??`${group.key}-${i}`}>
        <span className="org-item-copy"><strong>{x[group.nameKey]}</strong><small>{x[group.codeKey]||'—'} · ID {x.id??'—'}</small></span>
        <span className="org-item-right">
          <span className={`dot-status ${x.status}`}>{systemStatusLabel(x.status)}</span>
          {canManage&&<span className="org-row-actions">
            <button className="table-action edit" type="button" title={`Sửa ${group.title.toLowerCase()}`} onClick={()=>open({kind:'org',type:group.key,title:`Chỉnh sửa ${group.title}`,item:x})}><Edit3/></button>
            <button className="table-action delete" type="button" title={`Xóa ${group.title.toLowerCase()}`} onClick={()=>open({kind:'delete-org',type:group.key,label:group.title,item:x,title:`Xóa ${group.title}`})}><Trash2/></button>
          </span>}
        </span>
      </div>;
    })}</div>
  </section>)}</div>;
}

function UsersTable({data,canManage,currentUser,open}){
  const currentLegacyId=String(currentUser?.id??'');
  const currentMongoId=String(currentUser?._id??'');
  return <section className="card system-users-card">
    <div className="card-head"><div><h3>Tài khoản hệ thống</h3><p>Quản lý đăng nhập, liên kết nhân viên, vai trò và trạng thái tài khoản.</p></div>{canManage&&<div className="page-actions"><button className="btn ghost" onClick={()=>open({kind:'user-import',title:'Tạo nhiều tài khoản'})}><UploadCloud/> Tạo hàng loạt</button><button className="btn primary" onClick={()=>open({kind:'user',title:'Tạo tài khoản mới'})}><Plus/> Thêm tài khoản</button></div>}</div>
    <div className="table-wrap"><table className="system-users-table"><thead><tr><th>Tài khoản</th><th>Nhân viên</th><th>Vai trò</th><th>Đăng nhập gần nhất</th><th>Trạng thái</th>{canManage&&<th className="actions-col">Thao tác</th>}</tr></thead><tbody>{data.items.map((u,i)=>{
      const manageId=String(u.manage_id??u.id??u._id??'');
      const isSelf=Boolean((currentLegacyId&&String(u.id??'')===currentLegacyId)||(currentMongoId&&manageId===currentMongoId));
      const accountType=u.account_type||resolveAccountTypeLabel(u);
      return <tr key={manageId||u.username||i}>
        <td><div className="system-user-identity"><span><UserRound/></span><div><div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}><strong>{u.username}</strong><span className={`badge ${accountType==='Nhân viên'?'neutral':'info'}`} style={{fontSize:10.5}}>{accountType}</span></div><small>{u.email||'Chưa có email'}</small></div></div></td>
        <td>{u.employee_name||<span className="muted-text">Không liên kết</span>}</td>
        <td>{u.is_super_admin?'Toàn quyền hệ thống':(u.roles?.map(r=>r.role_name||r.role_code).filter(Boolean).join(', ')||u.role_display||'Nhân viên (mặc định)')}</td>
        <td>{u.last_login_at?new Date(u.last_login_at).toLocaleString('vi-VN'):'—'}{u.must_change_password?<small className="block" style={{color:'#b45309',fontWeight:600}}>Chưa đổi MK ban đầu</small>:null}</td>
        <td><span className={`dot-status ${u.status}`}>{systemStatusLabel(u.status)}</span></td>
        {canManage&&<td><div className="row-actions">
          <button className="table-action edit" title="Sửa tài khoản" onClick={()=>open({kind:'user',title:`Chỉnh sửa tài khoản ${u.username}`,user:u})}><Edit3/></button>
          <button className="table-action edit" disabled={isSelf} title={isSelf?'Dùng đổi mật khẩu cá nhân cho tài khoản đang đăng nhập':'Đặt lại mật khẩu'} onClick={()=>!isSelf&&open({kind:'reset-password',title:`Đặt lại mật khẩu · ${u.username}`,user:u})}><KeyRound/></button>
          <button className="table-action delete" disabled={isSelf} title={isSelf?'Không thể xóa tài khoản đang đăng nhập':'Xóa tài khoản'} onClick={()=>!isSelf&&open({kind:'delete-user',title:'Xóa tài khoản',user:u})}><Trash2/></button>
        </div></td>}
      </tr>;
    })}</tbody></table></div>
    {canManage&&    <div className="system-users-note"><ShieldCheck/><span>Mật khẩu tạm chỉ hiển thị một lần, tài khoản phải đổi mật khẩu khi đăng nhập lần đầu. Đặt lại mật khẩu sẽ thu hồi các phiên đang đăng nhập.</span></div>}
  </section>;
}

function RolesTable({data,canManage,open}){
  return <section className="card"><div className="card-head"><div><h3>Vai trò & quyền</h3><p>RBAC được giữ nguyên từ hệ thống hiện tại.</p></div>{canManage&&<button className="btn primary" onClick={()=>open({kind:'role',title:'Tạo vai trò'})}><Plus/> Tạo vai trò</button>}</div><div className="role-grid">{data.roles.map((r,i)=><article className="role-card" key={r.id??r.role_code??i}><span className="role-icon"><ShieldCheck/></span><div><small>{r.role_code} · ID {r.id??'—'}</small><h3>{r.role_name}</h3><p>{r.description}</p><strong>{r.permission_ids.length} quyền</strong></div></article>)}</div></section>;
}

function OrgForm({type,initial,done}){
  const singular=type==='branches'?'branch':type==='departments'?'department':'position';
  const nameKey=`${singular}_name`,codeKey=`${singular}_code`;
  const edit=Boolean(initial);
  const [f,setF]=useState({
    [nameKey]:initial?.[nameKey]||'',
    [codeKey]:initial?.[codeKey]||'',
    status:initial?.status||'active'
  });
  const [error,setError]=useState(''),[busy,setBusy]=useState(false);
  const submit=async e=>{
    e.preventDefault();setBusy(true);setError('');
    try{
      const target=initial?.manage_id??initial?._id??initial?.id;
      await api(edit?`/system/organization/${type}/${encodeURIComponent(target)}`:`/system/organization/${type}`,{
        method:edit?'PUT':'POST',body:JSON.stringify(f)
      });
      done();
    }catch(err){setError(err.message)}finally{setBusy(false)}
  };
  return <form className="form-stack org-editor-form" onSubmit={submit}>
    {error&&<div className="form-error">{error}</div>}
    {edit&&<div className="org-edit-identity"><Building2/><span><strong>{initial?.[nameKey]}</strong><small>ID liên kết: {initial?.id??'—'} · {initial?.[codeKey]}</small></span></div>}
    <label>Tên<input required minLength="2" maxLength="120" value={f[nameKey]} onChange={e=>setF({...f,[nameKey]:e.target.value})} placeholder="Nhập tên hiển thị"/></label>
    <div className="two-col">
      <label>Mã<input required minLength="2" maxLength="30" pattern="[A-Za-z0-9._\-]+" value={f[codeKey]} onChange={e=>setF({...f,[codeKey]:e.target.value.toUpperCase()})} placeholder="Ví dụ: CN010"/></label>
      <label>Trạng thái<select value={f.status} onChange={e=>setF({...f,status:e.target.value})}><option value="active">Đang hoạt động</option><option value="inactive">Ngưng hoạt động</option></select></label>
    </div>
    <div className="modal-form-actions"><button className="btn primary" disabled={busy}><Save/>{busy?'Đang lưu...':edit?'Lưu thay đổi':'Thêm mới'}</button></div>
  </form>;
}

function DeleteOrgConfirm({type,item,label,done,cancel}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const singular=type==='branches'?'branch':type==='departments'?'department':'position';
  const nameKey=`${singular}_name`,codeKey=`${singular}_code`;
  const remove=async()=>{
    setBusy(true);setError('');
    try{
      const target=item?.manage_id??item?._id??item?.id;
      await api(`/system/organization/${type}/${encodeURIComponent(target)}`,{method:'DELETE'});
      done();
    }catch(err){setError(err.message)}finally{setBusy(false)}
  };
  return <div className="delete-user-confirm delete-org-confirm">
    <span className="danger-icon"><AlertTriangle/></span>
    <div><h3>Xác nhận xóa {label.toLowerCase()}?</h3><p><strong>{item?.[nameKey]}</strong> ({item?.[codeKey]}) sẽ bị xóa khỏi danh mục. Nếu đang có nhân viên sử dụng, hệ thống sẽ chặn thao tác để tránh sai dữ liệu.</p></div>
    {error&&<div className="form-error">{error}</div>}
    <div className="confirm-actions"><button className="btn ghost" type="button" onClick={cancel} disabled={busy}>Hủy</button><button className="btn danger" type="button" onClick={remove} disabled={busy}><Trash2/>{busy?'Đang xóa...':'Xóa'}</button></div>
  </div>;
}

function findDefaultEmployeeRoleId(roles=[]){
  const elevatedCodes=new Set(['ADMIN','CUSTOM_ADMIN','SUPER_ADMIN','HR','HCNS','MANAGER','ACCOUNTANT','VAN_THU']);
  const candidates=(Array.isArray(roles)?roles:[]).filter(r=>{
    if(!r||r.id==null||!Number.isFinite(Number(r.id)))return false;
    if(r.is_active===false||r.is_active===0||String(r.status||'active').toLowerCase()==='inactive')return false;
    const code=String(r.role_code||'').trim().toUpperCase();
    const name=String(r.role_name||'').trim();
    if(elevatedCodes.has(code)||/admin|quản trị|system|custom_admin/i.test(`${code} ${name}`))return false;
    if(Array.isArray(r.permission_ids)&&r.permission_ids.length>0)return false;
    return true;
  });
  const match=candidates.find(r=>String(r.role_code||'').trim().toUpperCase()==='EMPLOYEE')
    ||candidates.find(r=>/^nhân viên$/i.test(String(r.role_name||'').trim()));
  return match?Number(match.id):null;
}

function UserForm({roles,initial,canSetSuperAdmin=false,onCreated,done}){
  const edit=Boolean(initial);
  const defaultEmployeeRoleId=useMemo(()=>findDefaultEmployeeRoleId(roles),[roles]);
  const sortedRoles=useMemo(()=>{
    const list=[...(Array.isArray(roles)?roles:[])];
    return list.sort((a,b)=>{
      const aDefault=Number(a.id)===defaultEmployeeRoleId?0:1;
      const bDefault=Number(b.id)===defaultEmployeeRoleId?0:1;
      if(aDefault!==bDefault)return aDefault-bDefault;
      return Number(a.id||999)-Number(b.id||999);
    });
  },[roles,defaultEmployeeRoleId]);
  const initialRoles=useMemo(
    ()=>edit
      ?(initial?.roles?.map(r=>Number(r.id)).filter(Number.isFinite)||[])
      :(defaultEmployeeRoleId!=null?[defaultEmployeeRoleId]:[]),
    [edit,initial,defaultEmployeeRoleId]
  );
  const [f,setF]=useState({
    username:initial?.username||'',email:initial?.email||'',password:initial?'':generateClientInitialPassword(),employee_id:initial?.employee_id||'',
    role_ids:initialRoles,status:initial?.status||'active',is_super_admin:Boolean(Number(initial?.is_super_admin)===1)
  });
  const [rolesTouched,setRolesTouched]=useState(false);
  useEffect(()=>{
    if(!edit&&!rolesTouched&&defaultEmployeeRoleId!=null&&f.role_ids.length===0){
      setF(x=>({...x,role_ids:[defaultEmployeeRoleId]}));
    }
  },[edit,rolesTouched,defaultEmployeeRoleId,f.role_ids.length]);
  const [showPassword,setShowPassword]=useState(!edit);
  const [copiedPwd,setCopiedPwd]=useState(false);
  const [employeeQuery,setEmployeeQuery]=useState(initial?.employee_name||'');
  const [employeeResults,setEmployeeResults]=useState([]);
  const [searching,setSearching]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState('');

  useEffect(()=>{
    const q=employeeQuery.trim();
    if(q.length<2){setEmployeeResults([]);return;}
    if(initial?.employee_name===q&&String(f.employee_id||'')===String(initial?.employee_id||''))return;
    const t=setTimeout(async()=>{
      setSearching(true);
      try{const r=await api(`/system/users/employee-search?q=${encodeURIComponent(q)}`);setEmployeeResults(r.items||[])}catch{setEmployeeResults([])}finally{setSearching(false)}
    },250);
    return()=>clearTimeout(t);
  },[employeeQuery]);

  const chooseEmployee=e=>{
    setF(x=>({...x,employee_id:e.id??''}));
    setEmployeeQuery(`${e.full_name}${e.employee_code?` · ${e.employee_code}`:''}`);
    setEmployeeResults([]);
  };
  const clearEmployee=()=>{setF(x=>({...x,employee_id:''}));setEmployeeQuery('');setEmployeeResults([])};
  const toggleRole=roleId=>{
    setRolesTouched(true);
    setF(x=>({
      ...x,
      role_ids:x.role_ids.includes(roleId)?x.role_ids.filter(id=>id!==roleId):[...x.role_ids,roleId]
    }));
  };

  const selectedRoleObjs=useMemo(()=>roles.filter(r=>f.role_ids.includes(Number(r.id))),[roles,f.role_ids]);
  const previewAccountType=resolveAccountTypeLabel({is_super_admin:f.is_super_admin?1:0},selectedRoleObjs);

  const regeneratePassword=()=>{
    setF(x=>({...x,password:generateClientInitialPassword()}));
    setShowPassword(true);
    setCopiedPwd(false);
  };

  const copyDraftPassword=async()=>{
    if(!f.password)return;
    try{await navigator.clipboard.writeText(f.password);setCopiedPwd(true);setTimeout(()=>setCopiedPwd(false),2000);}catch{}
  };

  const submit=async e=>{
    e.preventDefault();setBusy(true);setError('');
    try{
      const payload={
        ...f,
        username:String(f.username||'').trim(),
        email:String(f.email||'').trim(),
        password:String(f.password||'').trim(),
        employee_id:f.employee_id||null
      };
      if(!canSetSuperAdmin)delete payload.is_super_admin;
      if(edit&&!payload.password)delete payload.password;
      const target=initial?.manage_id??initial?.id??initial?._id;
      const res=await api(edit?`/system/users/${encodeURIComponent(target)}`:'/system/users',{method:edit?'PUT':'POST',body:JSON.stringify(payload)});
      if(!edit&&res?.temporary_password&&onCreated){
        onCreated(res);
        return;
      }
      done(edit?'Đã cập nhật tài khoản thành công.':'Đã tạo tài khoản mới thành công.');
    }catch(err){setError(err.message)}finally{setBusy(false)}
  };

  return <form className="form-stack system-user-form" onSubmit={submit}>
    {error&&<div className="form-error">{error}</div>}
    {initial?.is_super_admin?<div className="user-admin-notice"><ShieldCheck/><span><strong>Tài khoản Super Admin</strong><small>Tài khoản này có toàn quyền hệ thống độc lập với vai trò RBAC.</small></span></div>:null}
    <div className="two-col">
      <label>Tài khoản<input required minLength="3" maxLength="64" pattern="[A-Za-z0-9._\-]+" value={f.username} onChange={e=>setF({...f,username:e.target.value})} onBlur={e=>setF(x=>({...x,username:e.target.value.trim()}))} autoComplete="off"/></label>
      <label>Email<input type="email" maxLength="254" value={f.email} onChange={e=>setF({...f,email:e.target.value})} onBlur={e=>setF(x=>({...x,email:e.target.value.trim()}))} placeholder="email@congty.vn"/></label>
    </div>
    <div className="two-col">
      {!edit&&<label>Mật khẩu ban đầu
        <div style={{display:'flex',gap:6,alignItems:'center'}}>
          <div className="input-with-icon" style={{flex:1}}><KeyRound/><input minLength="8" maxLength="72" type={showPassword?'text':'password'} value={f.password} onChange={e=>setF({...f,password:e.target.value})} onBlur={e=>setF(x=>({...x,password:e.target.value.trim()}))} placeholder="Tự động tạo hoặc nhập ≥ 8 ký tự" autoComplete="new-password"/></div>
          <button type="button" className="icon-button small" title={showPassword?'Ẩn mật khẩu':'Hiện mật khẩu'} aria-label={showPassword?'Ẩn mật khẩu':'Hiện mật khẩu'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={15}/>:<Eye size={15}/>}</button>
          <button type="button" className="icon-button small" title="Tạo mật khẩu ngẫu nhiên mới" aria-label="Tạo mật khẩu ngẫu nhiên mới" onClick={regeneratePassword}><RefreshCw size={15}/></button>
          <button type="button" className="icon-button small" title="Sao chép mật khẩu" aria-label="Sao chép mật khẩu" onClick={copyDraftPassword}>{copiedPwd?<CheckCircle2 size={15}/>:<Copy size={15}/>}</button>
        </div>
        <small className="field-help">Đã tạo sẵn mật khẩu ban đầu (có thể sửa hoặc bỏ trống để hệ thống tự sinh). Người dùng phải đổi ở lần đăng nhập đầu tiên.</small>
      </label>}
      <label>Trạng thái<select value={f.status} onChange={e=>setF({...f,status:e.target.value})}><option value="active">Đang hoạt động</option><option value="inactive">Ngưng hoạt động</option><option value="locked">Khóa đăng nhập</option></select></label>
    </div>
    {canSetSuperAdmin&&!edit&&<div className="two-col">
      <label>Phân loại tài khoản
        <select value={f.is_super_admin?'admin':'staff'} onChange={e=>setF(x=>({...x,is_super_admin:e.target.value==='admin'}))}>
          <option value="staff">Nhân viên (phân quyền theo vai trò bên dưới)</option>
          <option value="admin">Admin · Super Admin (Toàn quyền hệ thống)</option>
        </select>
      </label>
      <div style={{display:'flex',alignItems:'flex-end',paddingBottom:6}}>
        <span className={`badge ${previewAccountType==='Nhân viên'?'neutral':'info'}`}>Đang cấu hình: {previewAccountType}</span>
      </div>
    </div>}
    <div className="user-role-field"><div className="role-field-label"><span>Vai trò ({previewAccountType})</span><small>Mặc định chọn vai trò thấp nhất (Nhân viên). Có thể chọn một hoặc nhiều vai trò.</small></div><div className="user-role-selector">{sortedRoles.length?sortedRoles.map((r,i)=>{const roleId=Number(r.id);const selected=Number.isFinite(roleId)&&f.role_ids.includes(roleId);return <button type="button" className={selected?'selected':''} key={r.id??r.role_code??i} onClick={()=>Number.isFinite(roleId)&&toggleRole(roleId)} disabled={!Number.isFinite(roleId)}><span className="role-check">{selected?'✓':''}</span><span><strong>{r.role_name}</strong><small>{r.role_code||`ID ${r.id??'—'}`}</small></span></button>}):<div className="role-selector-empty">Chưa có vai trò khả dụng. Hãy tạo vai trò tại mục Vai trò & phân quyền.</div>}</div>{!f.role_ids.length&&!f.is_super_admin&&<small className="field-help">Tài khoản chưa được gán vai trò RBAC (mặc định: Nhân viên).</small>}</div>
    <label className="employee-link-field">Liên kết nhân viên
      <div className="employee-search-input"><Search/><input value={employeeQuery} onChange={e=>{setEmployeeQuery(e.target.value);if(!e.target.value)setF(x=>({...x,employee_id:''}))}} placeholder="Tìm theo tên, mã nhân viên hoặc số điện thoại..."/>{(employeeQuery||f.employee_id)&&<button type="button" onClick={clearEmployee}><X/></button>}</div>
      {searching&&<small className="field-help">Đang tìm nhân viên...</small>}
      {employeeResults.length>0&&<div className="employee-search-results">{employeeResults.map((e,i)=><button type="button" key={e.id??i} onClick={()=>chooseEmployee(e)}><span><UserRound/></span><div><strong>{e.full_name}</strong><small>{e.employee_code||'Chưa có mã'} · {e.phone||'Chưa có SĐT'}</small></div></button>)}</div>}
      {f.employee_id&&<small className="field-help success">Đã liên kết với hồ sơ nhân viên ID {f.employee_id}.</small>}
    </label>
    <div className="modal-form-actions"><button type="submit" className="btn primary" disabled={busy}><Save/>{busy?'Đang lưu...':edit?'Lưu thay đổi':'Tạo tài khoản'}</button></div>
  </form>;
}

function UserBulkImportForm({onComplete}){
  const [file,setFile]=useState(null),[preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const chooseFile=e=>{
    const selected=e.target.files?.[0]||null;
    setPreview(null);setError('');
    if(selected&&selected.size>10*1024*1024){setFile(null);setError('File không được vượt quá 10 MB.');return}
    if(selected&&!/\.(xlsx?|csv)$/i.test(selected.name)){setFile(null);setError('Chỉ hỗ trợ file XLS, XLSX hoặc CSV.');return}
    setFile(selected);
  };
  const downloadTemplate=async()=>{
    setBusy(true);setError('');
    try{
      const blob=await api('/system/users/import/template');
      const url=URL.createObjectURL(blob),a=document.createElement('a');
      a.href=url;a.download='TH79_Mau_TaoTaiKhoan.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(ex){setError(ex.message||'Không tải được file mẫu.')}finally{setBusy(false)}
  };
  const inspect=async()=>{
    if(!file)return;
    setBusy(true);setError('');
    const body=new FormData();body.append('file',file);
    try{setPreview(await api('/system/users/import/preview',{method:'POST',body}))}
    catch(ex){setError(ex.message||'Không thể kiểm tra file.')}finally{setBusy(false)}
  };
  const confirm=async()=>{
    if(!preview?.summary?.valid||preview.summary.errors)return;
    setBusy(true);setError('');
    try{
      const result=await api('/system/users/import/confirm',{
        method:'POST',
        body:JSON.stringify({rows:preview.preview.map(item=>({row:item.row,data:item.data}))})
      });
      onComplete(result.created||[]);
    }catch(ex){
      if(ex.payload?.preview)setPreview({preview:ex.payload.preview,summary:ex.payload.summary});
      setError(ex.message||'Không thể tạo tài khoản.');
    }
    finally{setBusy(false)}
  };
  return <div className="form-stack">
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="upload-zone">
      <UploadCloud size={34}/>
      <h3>Chọn danh sách tài khoản</h3>
      <p>Excel hoặc CSV, tối đa 10 MB và 500 tài khoản. Chỉ thêm tài khoản đã có hồ sơ nhân viên (nếu liên kết).</p>
      <input type="file" accept=".xlsx,.xls,.csv" onChange={chooseFile}/>
      {file&&<strong>{file.name}</strong>}
      <div className="page-actions">
        <button type="button" className="btn ghost" onClick={downloadTemplate} disabled={busy}><Download/> File mẫu</button>
        <button type="button" className="btn primary" onClick={inspect} disabled={!file||busy}>{busy?'Đang kiểm tra...':'Kiểm tra dữ liệu'}</button>
      </div>
    </div>
    {preview&&<>
      <div className="preview-summary"><span><b>{preview.summary.total}</b> Tổng dòng</span><span className="ok"><b>{preview.summary.valid}</b> Hợp lệ</span><span className="bad"><b>{preview.summary.errors}</b> Có lỗi</span></div>
      <div className="table-wrap"><table><thead><tr><th>Dòng</th><th>Tài khoản</th><th>Email</th><th>Liên kết nhân viên</th><th>Vai trò</th><th>Lỗi</th></tr></thead><tbody>
        {preview.preview.map(item=><tr key={item.row}>
          <td>{item.row}</td><td>{item.data.username||'—'}</td><td>{item.data.email||'—'}</td>
          <td><EmployeeSearchPicker employeeId={item.data.employee_id} onChange={employee=>setPreview(current=>{
            const updated=current.preview.map(row=>row.row===item.row?{
              ...row,
              data:{...row.data,employee_id:employee?.id||null},
              errors:row.errors.filter(message=>!(/^(Mã nhân viên liên kết|Nhân viên đã được liên kết)/.test(message)))
            }:row)
            const errors=updated.filter(row=>row.errors.length).length;
            return {...current,preview:updated,summary:{...current.summary,valid:updated.length-errors,errors}};
          })}/></td>
          <td>{item.data.role_ids.join(', ')||'—'}</td><td>{item.errors.length?<span className="error-text">{item.errors.join('; ')}</span>:<span className="success-text">Hợp lệ</span>}</td>
        </tr>)}
      </tbody></table></div>
      <div className="system-users-note"><ShieldCheck/><span>Mật khẩu tạm riêng sẽ được tạo cho từng người và chỉ hiển thị một lần sau khi xác nhận. Hãy chuyển cho từng nhân viên qua kênh an toàn.</span></div>
      <div className="modal-form-actions"><button type="button" className="btn primary" onClick={confirm} disabled={busy||!preview.summary.valid||preview.summary.errors>0}>{busy?'Đang tạo...':`Tạo ${preview.summary.valid} tài khoản`}</button></div>
    </>}
  </div>;
}

function EmployeeSearchPicker({employeeId,onChange}){
  const [query,setQuery]=useState('');
  const [selected,setSelected]=useState(employeeId?{id:employeeId,full_name:`Mã NV ${employeeId}`}:null);
  const [results,setResults]=useState([]);
  const [searching,setSearching]=useState(false);
  const [error,setError]=useState('');

  useEffect(()=>{
    setSelected(current=>String(current?.id??'')===String(employeeId??'')
      ?current
      :employeeId?{id:employeeId,full_name:`Mã NV ${employeeId}`}:null);
  },[employeeId]);

  useEffect(()=>{
    const term=query.trim();
    if(term.length<2){setResults([]);return}
    const timer=setTimeout(async()=>{
      setSearching(true);setError('');
      try{
        const response=await api(`/system/users/employee-search?q=${encodeURIComponent(term)}`);
        setResults(response.items||[]);
      }catch(ex){setError(ex.message||'Không tìm được nhân viên.')}
      finally{setSearching(false)}
    },250);
    return()=>clearTimeout(timer);
  },[query]);

  const choose=employee=>{
    setSelected(employee);setQuery('');setResults([]);onChange(employee);
  };
  const clear=()=>{
    setSelected(null);setQuery('');setResults([]);onChange(null);
  };

  return <div className="employee-link-field bulk-employee-picker">
    <div className="employee-search-input">
      <Search/>
      <input value={selected?`${selected.full_name}${selected.employee_code?` · ${selected.employee_code}`:''}`:query}
        onChange={event=>{setSelected(null);setQuery(event.target.value);if(employeeId)onChange(null)}}
        placeholder="Tìm tên, mã hoặc số điện thoại..." aria-label="Tìm nhân viên để liên kết"/>
      {(selected||query)&&<button type="button" onClick={clear} aria-label="Bỏ liên kết nhân viên"><X/></button>}
    </div>
    {searching&&<small className="field-help">Đang tìm...</small>}
    {error&&<small className="field-help error-text">{error}</small>}
    {results.length>0&&<div className="employee-search-results">{results.map((employee,index)=><button type="button" key={employee.id??index} onClick={()=>choose(employee)}>
      <span><UserRound/></span><div><strong>{employee.full_name}</strong><small>{employee.employee_code||'Chưa có mã'} · {employee.phone||'Chưa có SĐT'}</small></div>
    </button>)}</div>}
    {!searching&&query.trim().length>=2&&!results.length&&!error&&<small className="field-help">Không tìm thấy nhân viên.</small>}
  </div>;
}

function ResetUserPasswordForm({user,onComplete}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const reset=async()=>{
    setBusy(true);setError('');
    try{onComplete(await api(`/system/users/${encodeURIComponent(user.manage_id??user.id??user._id)}/reset-password`,{method:'POST'}))}
    catch(ex){setError(ex.message||'Không thể đặt lại mật khẩu.')}finally{setBusy(false)}
  };
  return <div className="form-stack">
    <p>Tạo mật khẩu tạm mới cho <strong>{user?.username}</strong>. Các phiên hiện tại sẽ bị đăng xuất và người dùng phải đổi mật khẩu khi đăng nhập lại.</p>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="modal-form-actions"><button type="button" className="btn primary" onClick={reset} disabled={busy}>{busy?'Đang đặt lại...':'Tạo mật khẩu tạm'}</button></div>
  </div>;
}

function TemporaryCredentials({credentials,close}){
  const [copied,setCopied]=useState(''),[error,setError]=useState('');
  const rows=credentials.map(item=>({username:item.username,password:item.temporary_password??item.temporaryPassword,accountType:item.account_type||resolveAccountTypeLabel(item),employee_id:item.employee_id||''}));
  const csvEscape=value=>`"${String(value??'').replace(/"/g,'""')}"`;
  const download=()=>{
    const lines=[['Tài khoản','Loại tài khoản','Mật khẩu tạm','Mã nhân viên'],...rows.map(item=>[item.username,item.accountType,item.password,item.employee_id])].map(line=>line.map(csvEscape).join(','));
    const blob=new Blob(['\uFEFF',lines.join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=url;a.download='TH79_MatKhauTam.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const copy=async(item)=>{
    setError('');
    try{await navigator.clipboard.writeText(`${item.username}\t${item.password}`);setCopied(item.username)}
    catch{setError('Không thể sao chép tự động. Hãy chọn và sao chép thông tin trực tiếp.')}
  };
  return <div className="form-stack">
    <div className="system-users-note"><ShieldCheck/><span>Mật khẩu ban đầu chỉ hiển thị một lần tại đây. Tài khoản phải đổi mật khẩu ngay lần đăng nhập đầu tiên; không gửi qua kênh công khai.</span></div>
    {error&&<div className="form-error" role="alert">{error}</div>}
    <div className="table-wrap"><table><thead><tr><th>Tài khoản</th><th>Loại</th><th>Mật khẩu ban đầu</th><th></th></tr></thead><tbody>
      {rows.map(item=><tr key={item.username}><td><strong>{item.username}</strong></td><td><span className={`badge ${item.accountType==='Nhân viên'?'neutral':'info'}`} style={{fontSize:11}}>{item.accountType}</span></td><td><code>{item.password}</code></td><td><button className="btn small ghost" type="button" onClick={()=>copy(item)}>{copied===item.username?<CheckCircle2/>:<Copy/>}{copied===item.username?'Đã sao chép':'Sao chép'}</button></td></tr>)}
    </tbody></table></div>
    <div className="modal-form-actions"><button className="btn ghost" type="button" onClick={download}><Download/> Tải CSV</button><button className="btn primary" type="button" onClick={close}>Đã lưu an toàn · Đóng</button></div>
  </div>;
}

function DeleteUserConfirm({user,done,cancel}){
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  const remove=async()=>{
    setBusy(true);setError('');
    try{
      const target=user?.manage_id??user?.id??user?._id;
      await api(`/system/users/${encodeURIComponent(target)}`,{method:'DELETE'});
      done(`Đã xóa tài khoản ${user.username}.`);
    }catch(err){setError(err.message)}finally{setBusy(false)}
  };
  return <div className="delete-user-confirm">
    <span className="danger-icon"><AlertTriangle/></span>
    <div><h3>Xác nhận xóa tài khoản?</h3><p>Tài khoản <strong>{user?.username}</strong> sẽ bị xóa khỏi hệ thống đăng nhập. Hồ sơ nhân viên được liên kết (nếu có) vẫn được giữ nguyên.</p></div>
    {error&&<div className="form-error">{error}</div>}
    <div className="confirm-actions"><button className="btn ghost" type="button" onClick={cancel} disabled={busy}>Hủy</button><button className="btn danger" type="button" onClick={remove} disabled={busy}><Trash2/>{busy?'Đang xóa...':'Xóa tài khoản'}</button></div>
  </div>;
}

function RoleForm({permissions,done}){
  const [f,setF]=useState({role_code:'',role_name:'',description:'',permission_ids:[]}),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const toggle=id=>setF(x=>({...x,permission_ids:x.permission_ids.includes(id)?x.permission_ids.filter(v=>v!==id):[...x.permission_ids,id]}));
  const submit=async e=>{e.preventDefault();setBusy(true);setError('');try{await api('/system/roles',{method:'POST',body:JSON.stringify(f)});done()}catch(err){setError(err.message)}finally{setBusy(false)}};
  return <form className="form-stack" onSubmit={submit}>{error&&<div className="form-error">{error}</div>}<div className="two-col"><label>Mã vai trò<input required minLength="2" maxLength="40" pattern="[A-Za-z0-9._\-]+" value={f.role_code} onChange={e=>setF({...f,role_code:e.target.value})}/></label><label>Tên vai trò<input required minLength="2" maxLength="120" value={f.role_name} onChange={e=>setF({...f,role_name:e.target.value})}/></label></div><label>Mô tả<input maxLength="500" value={f.description} onChange={e=>setF({...f,description:e.target.value})}/></label><div className="permission-grid">{permissions.map((p,i)=><label key={p.id??p.permission_code??i}><input type="checkbox" checked={f.permission_ids.includes(Number(p.id))} onChange={()=>toggle(Number(p.id))}/><span><strong>{p.permission_name}</strong><small>{p.permission_code}</small></span></label>)}</div><button className="btn primary" disabled={busy}>{busy?'Đang lưu...':'Lưu vai trò'}</button></form>;
}

function SecuritySettingsCard({settings,canManage,onSaved}){
  const [days,setDays]=useState(String(settings?.resigned_payslip_view_days??0));
  const [busy,setBusy]=useState(false),[error,setError]=useState('');

  useEffect(()=>{
    setDays(String(settings?.resigned_payslip_view_days??0));
  },[settings?.resigned_payslip_view_days]);

  const submit=async e=>{
    e.preventDefault();
    const num=Number(days);
    if(days===''||!Number.isInteger(num)||num<0||num>3650){
      setError('Số ngày phải là số nguyên từ 0 đến 3650.');
      return;
    }
    setBusy(true);setError('');
    try{
      const res=await api('/system/settings',{method:'PUT',body:JSON.stringify({resigned_payslip_view_days:num})});
      onSaved(Number(res?.resigned_payslip_view_days??num));
    }catch(err){setError(err.message||'Không thể lưu cấu hình.');}
    finally{setBusy(false)}
  };

  return <section className="card" style={{marginTop:16}}>
    <div className="card-head">
      <div><h3>Bảo mật tài khoản khi nhân viên nghỉ việc</h3><p>Tài khoản liên kết sẽ tự động bị khóa ngay khi nhân viên nghỉ việc hoặc bị xóa mềm.</p></div>
    </div>
    <form className="form-stack" onSubmit={submit}>
      {error&&<div className="form-error">{error}</div>}
      <div className="two-col" style={{alignItems:'end'}}>
        <label>Số ngày cho phép xem phiếu lương sau khi nghỉ việc (mặc định: 0 = khóa hoàn toàn)
          <input type="number" min="0" max="3650" step="1" disabled={!canManage||busy} value={days} onChange={e=>setDays(e.target.value)}/>
        </label>
        {canManage&&<div><button type="submit" className="btn primary" disabled={busy}><Save/>{busy?'Đang lưu...':'Lưu cấu hình'}</button></div>}
      </div>
      <small className="field-help">Khi đặt &gt; 0, nhân viên đã nghỉ việc trong thời hạn cấu hình chỉ được phép xem phiếu lương (chỉ đọc); toàn bộ chức năng khác vẫn bị chặn. Mọi thay đổi đều được ghi nhật ký hệ thống.</small>
    </form>
  </section>;
}

function systemStatusLabel(value){return ({active:'Đang hoạt động',inactive:'Ngưng hoạt động',locked:'Đã khóa',disabled:'Đã tắt',pending:'Chờ xử lý'})[String(value||'').toLowerCase()]||value||'—'}
