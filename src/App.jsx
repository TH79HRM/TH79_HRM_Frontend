import { lazy, Suspense } from 'react';
import { Link, Navigate, Routes, Route } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { Empty, Loading } from './components/ui';
import { useAuth } from './hooks/useAuth';

const Login = lazy(() => import('./pages/Login'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Employees = lazy(() => import('./pages/Employees'));
const EmployeeDetail = lazy(() => import('./pages/EmployeeDetail'));
const EmployeeForm = lazy(() => import('./pages/EmployeeForm'));
const EmployeeImport = lazy(() => import('./pages/EmployeeImport'));
const Onboarding = lazy(() => import('./pages/Onboarding'));
const Contracts = lazy(() => import('./pages/Contracts'));
const Payroll = lazy(() => import('./pages/Payroll'));
const Recruitment = lazy(() => import('./pages/Recruitment'));
const Training = lazy(() => import('./pages/Training'));
const Analytics = lazy(() => import('./pages/Analytics'));
const Activity = lazy(() => import('./pages/Activity'));
const System = lazy(() => import('./pages/System'));
const SelfService = lazy(() => import('./pages/SelfService'));
const Requests = lazy(() => import('./pages/Requests'));
const Reports = lazy(() => import('./pages/Reports'));
const Attendance = lazy(() => import('./pages/Attendance'));
const Leave = lazy(() => import('./pages/Leave'));
const Kiosk = lazy(() => import('./pages/Kiosk'));
const ChangePassword = lazy(() => import('./pages/ChangePassword'));
const NotFound = lazy(() => import('./pages/NotFound'));

function RequirePerm({ perm, anyOf, redirectTo = null, children }) {
  const { has, user } = useAuth();
  const allowed = perm
    ? has(perm)
    : Array.isArray(anyOf)
      ? anyOf.some(p => has(p))
      : true;

  if (allowed) return children;
  if (redirectTo) return <Navigate to={redirectTo} replace />;

  const fallbackPath = user?.employee_id || !has('dashboard.view') ? '/me' : '/';
  const fallbackLabel = fallbackPath === '/me' ? 'Về cổng cá nhân' : 'Về tổng quan';

  return (
    <div className="card" style={{ maxWidth: 560, margin: '48px auto', padding: 24 }}>
      <Empty
        title="Không có quyền truy cập"
        detail="Tài khoản của bạn chưa được cấp quyền truy cập trang này."
      />
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
        <Link className="btn primary" to={fallbackPath}>{fallbackLabel}</Link>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/kiosk" element={<Kiosk />} />
        <Route element={<AppLayout />}>
          <Route index element={<RequirePerm perm="dashboard.view" redirectTo="/me"><Dashboard /></RequirePerm>} />
          <Route path="employees" element={<RequirePerm perm="employee.view"><Employees /></RequirePerm>} />
          <Route path="employees/new" element={<RequirePerm perm="employee.create"><EmployeeForm /></RequirePerm>} />
          <Route path="employees/import" element={<RequirePerm perm="employee.import"><EmployeeImport /></RequirePerm>} />
          <Route path="employees/:id" element={<RequirePerm perm="employee.view"><EmployeeDetail /></RequirePerm>} />
          <Route path="employees/:id/edit" element={<RequirePerm perm="employee.update"><EmployeeForm /></RequirePerm>} />
          <Route path="onboarding" element={<RequirePerm perm="employee.view"><Onboarding /></RequirePerm>} />
          <Route path="contracts" element={<RequirePerm perm="contract.view"><Contracts /></RequirePerm>} />
          <Route path="attendance" element={<RequirePerm perm="attendance.view"><Attendance /></RequirePerm>} />
          <Route path="leave" element={<RequirePerm perm="attendance.view"><Leave /></RequirePerm>} />
          <Route path="payroll" element={<RequirePerm perm="payroll.view"><Payroll /></RequirePerm>} />
          <Route path="recruitment" element={<RequirePerm perm="recruitment.view"><Recruitment /></RequirePerm>} />
          <Route path="training" element={<RequirePerm perm="training.view"><Training /></RequirePerm>} />
          <Route path="analytics" element={<RequirePerm perm="report.view"><Analytics /></RequirePerm>} />
          <Route path="reports" element={<RequirePerm perm="report.view"><Reports /></RequirePerm>} />
          <Route path="activity" element={<RequirePerm perm="audit.view"><Activity /></RequirePerm>} />
          <Route path="system" element={<RequirePerm anyOf={['organization.view', 'user.view', 'role.view', 'audit.view']}><System /></RequirePerm>} />
          <Route path="me" element={<SelfService />} />
          <Route path="self-service/requests" element={<RequirePerm perm="employee.update"><Requests /></RequirePerm>} />
          <Route path="change-password" element={<ChangePassword />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
