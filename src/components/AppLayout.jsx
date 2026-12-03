import {useEffect, useState} from 'react';
import {Navigate, Outlet, useLocation, useNavigate} from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import CommandPalette from './CommandPalette';
import Copilot from './Copilot';
import MobileBottomNav from './MobileBottomNav';
import {useAuth} from '../hooks/useAuth';
import {Loading} from './ui';

function resolveMobileTitle(pathname){
  if(pathname==='/') return 'Tổng quan';
  if(pathname==='/employees') return 'Hồ sơ nhân sự';
  if(pathname==='/employees/new') return 'Thêm nhân viên';
  if(pathname==='/employees/import') return 'Nhập nhân sự';
  if(/^\/employees\/[^/]+\/edit$/.test(pathname)) return 'Cập nhật nhân sự';
  if(/^\/employees\/[^/]+$/.test(pathname)) return 'Chi tiết nhân sự';
  if(pathname.startsWith('/onboarding')) return 'Onboarding';
  if(pathname.startsWith('/contracts')) return 'Hợp đồng';
  if(pathname.startsWith('/attendance')) return 'Chấm công';
  if(pathname.startsWith('/leave')) return 'Nghỉ phép & OT';
  if(pathname.startsWith('/payroll')) return 'Tiền lương';
  if(pathname.startsWith('/recruitment')) return 'Tuyển dụng';
  if(pathname.startsWith('/training')) return 'Đào tạo';
  if(pathname.startsWith('/analytics')) return 'People Analytics';
  if(pathname.startsWith('/reports')) return 'Báo cáo';
  if(pathname.startsWith('/activity')) return 'Hoạt động';
  if(pathname.startsWith('/system')) return 'Hệ thống';
  if(pathname.startsWith('/self-service/requests')) return 'Duyệt yêu cầu';
  if(pathname.startsWith('/me')) return 'Cá nhân';
  if(pathname.startsWith('/change-password')) return 'Đổi mật khẩu';
  return 'TH79 HRM';
}

export default function AppLayout(){
  const {user,loading,verifySession}=useAuth();
  const location=useLocation();
  const nav=useNavigate();
  const [commandOpen,setCommandOpen]=useState(false);
  const [mobileNavOpen,setMobileNavOpen]=useState(false);
  const [subnavCollapsed,setSubnavCollapsed]=useState(()=>localStorage.getItem('th79_subnav_collapsed')==='1');

  useEffect(()=>{
    const onPageShow=event=>{
      if(event.persisted){
        verifySession().then(ok=>{
          if(!ok)nav('/login',{replace:true});
        });
      }
    };
    window.addEventListener('pageshow',onPageShow);
    return()=>window.removeEventListener('pageshow',onPageShow);
  },[verifySession,nav]);

  const toggleSubnav=()=>{
    setSubnavCollapsed(prev=>{
      const next=!prev;
      localStorage.setItem('th79_subnav_collapsed',next?'1':'0');
      return next;
    });
  };

  useEffect(()=>{
    const mq=window.matchMedia('(min-width: 981px)');
    const syncDesktop=e=>{if(e.matches)setMobileNavOpen(false)};
    if(mq.matches)setMobileNavOpen(false);
    mq.addEventListener?.('change',syncDesktop);
    const onKey=e=>{
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();
        setCommandOpen(true);
      }
      if(e.key==='Escape'){
        setCommandOpen(false);
        setMobileNavOpen(false);
      }
    };
    window.addEventListener('keydown',onKey);
    return()=>{
      window.removeEventListener('keydown',onKey);
      mq.removeEventListener?.('change',syncDesktop);
    };
  },[]);

  if(loading) return <Loading/>;
  if(!user) return <Navigate to="/login" replace/>;
  if(user.must_change_password&&location.pathname!=='/change-password') return <Navigate to="/change-password" replace/>;

  const mobileTitle=resolveMobileTitle(location.pathname);

  return <div className={`app-shell php-ui-shell base-ui-shell ${subnavCollapsed?'subnav-collapsed':''}`} data-route={location.pathname}>
    <Sidebar
      mobileOpen={mobileNavOpen}
      onMobileClose={()=>setMobileNavOpen(false)}
      onCommand={()=>setCommandOpen(true)}
      collapsed={subnavCollapsed}
      onToggleCollapse={toggleSubnav}
    />
    {mobileNavOpen&&<button className="sidebar-backdrop" aria-label="Đóng menu" onClick={()=>setMobileNavOpen(false)}/>}
    <main className="main-area base-main-area" data-mobile-title={mobileTitle}>
      <Header onCommand={()=>setCommandOpen(true)} onMenu={()=>setMobileNavOpen(true)} mobileTitle={mobileTitle}/>
      <div className="page-wrap base-page-wrap"><Outlet/></div>
    </main>
    <CommandPalette open={commandOpen} onClose={()=>setCommandOpen(false)}/>
    <Copilot/>
    <MobileBottomNav/>
  </div>;
}
