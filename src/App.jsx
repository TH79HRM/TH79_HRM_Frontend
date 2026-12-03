import { lazy, Suspense } from 'react';
import { Routes, Route } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { Loading } from './components/ui';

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

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/kiosk" element={<Kiosk />} />
        <Route element={<AppLayout />}>
          <Route index element={<Dashboard />} />
          <Route path="employees" element={<Employees />} />
          <Route path="employees/new" element={<EmployeeForm />} />
          <Route path="employees/import" element={<EmployeeImport />} />
          <Route path="employees/:id" element={<EmployeeDetail />} />
          <Route path="employees/:id/edit" element={<EmployeeForm />} />
          <Route path="onboarding" element={<Onboarding />} />
          <Route path="contracts" element={<Contracts />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="leave" element={<Leave />} />
          <Route path="payroll" element={<Payroll />} />
          <Route path="recruitment" element={<Recruitment />} />
          <Route path="training" element={<Training />} />
          <Route path="analytics" element={<Analytics />} />
          <Route path="reports" element={<Reports />} />
          <Route path="activity" element={<Activity />} />
          <Route path="system" element={<System />} />
          <Route path="me" element={<SelfService />} />
          <Route path="self-service/requests" element={<Requests />} />
          <Route path="change-password" element={<ChangePassword />} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
