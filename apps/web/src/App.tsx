import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { Layout } from '@/components/Layout';
import { Spinner } from '@/components/ui';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { EmployeesPage } from '@/pages/EmployeesPage';
import { EmployeeProfilePage } from '@/pages/EmployeeProfilePage';
import { MyDashboardPage } from '@/pages/MyDashboardPage';
import { LogEvaluationPage } from '@/pages/LogEvaluationPage';
import { RubricPage } from '@/pages/RubricPage';
import { ReportsPage } from '@/pages/ReportsPage';
import { UsersPage } from '@/pages/UsersPage';
import { LeavePage } from '@/pages/LeavePage';
import { PermissionPage } from '@/pages/PermissionPage';
import { FeedbackPage } from '@/pages/FeedbackPage';
import { AskerPage } from '@/pages/AskerPage';
import { KraPage } from '@/pages/KraPage';
import { StagesPage } from '@/pages/StagesPage';
import { SalesPage } from '@/pages/SalesPage';
import { SalesCompaniesPage } from '@/pages/SalesCompaniesPage';
import { BillingPage } from '@/pages/BillingPage';
import { InvoicePrintPage } from '@/pages/InvoicePrintPage';
import { EmploymentPage } from '@/pages/EmploymentPage';
import { TimeClockPage } from '@/pages/TimeClockPage';
import { GoalsPage } from '@/pages/GoalsPage';
import { PayrollPage } from '@/pages/PayrollPage';
import { ProjectsDashboardPage } from '@/pages/ProjectsDashboardPage';
import { ResourcingPage } from '@/pages/ResourcingPage';
import { UpcomingProjectsPage } from '@/pages/UpcomingProjectsPage';
import { LoginActivityPage } from '@/pages/LoginActivityPage';
import { LandingPage } from '@/pages/LandingPage';
import { ArchitectureTimelinePage } from '@/pages/timelines/ArchitectureTimelinePage';
import { DetailingTimelinePage } from '@/pages/timelines/DetailingTimelinePage';
import { MemberDetailPage } from '@/pages/timelines/MemberDetailPage';
import type { Role } from '@/lib/types';

function FullScreenLoader() {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

function Protected({ children, roles }: { children: JSX.Element; roles?: Role[] }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return <Layout>{children}</Layout>;
}

/** Like Protected but without the app nav chrome — for full-page printable documents. */
function ProtectedBare({ children, roles }: { children: JSX.Element; roles?: Role[] }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (roles && !roles.includes(user.role)) return <Navigate to="/" replace />;
  return children;
}

/** Root: landing for logged-out visitors; Admin -> ops Dashboard; Senior/Junior -> their own self-dashboard. */
function Home() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!user) return <LandingPage />;
  return (
    <Protected>
      {user.role === 'ADMIN' ? <DashboardPage /> : <MyDashboardPage />}
    </Protected>
  );
}

export function App() {
  const { user, loading } = useAuth();

  return (
    <Routes>
      <Route
        path="/login"
        element={loading ? <FullScreenLoader /> : user ? <Navigate to="/" replace /> : <LoginPage />}
      />
      <Route path="/" element={<Home />} />

      {/* Admin-only "everything else" */}
      <Route path="/employees" element={<Protected roles={['ADMIN']}><EmployeesPage /></Protected>} />
      <Route path="/users" element={<Protected roles={['ADMIN']}><UsersPage /></Protected>} />
      <Route path="/employment" element={<Protected roles={['ADMIN']}><EmploymentPage /></Protected>} />
      <Route path="/payroll" element={<Protected roles={['ADMIN']}><PayrollPage /></Protected>} />
      <Route path="/login-activity" element={<Protected roles={['ADMIN']}><LoginActivityPage /></Protected>} />

      {/* Projects — manager tier (+ Upcoming open to all) */}
      <Route path="/projects" element={<Protected roles={['ADMIN', 'SENIOR']}><ProjectsDashboardPage /></Protected>} />
      <Route path="/resourcing" element={<Protected roles={['ADMIN', 'SENIOR']}><ResourcingPage /></Protected>} />
      <Route path="/upcoming" element={<Protected><UpcomingProjectsPage /></Protected>} />

      {/* Sales — manager tier */}
      <Route path="/sales" element={<Protected roles={['ADMIN', 'SENIOR']}><SalesPage /></Protected>} />
      <Route path="/sales/companies" element={<Protected roles={['ADMIN', 'SENIOR']}><SalesCompaniesPage /></Protected>} />

      {/* Billing Tracker + printable invoice/proforma */}
      <Route path="/billing" element={<Protected roles={['ADMIN', 'SENIOR']}><BillingPage /></Protected>} />
      <Route path="/billing/invoices/:id/print" element={<ProtectedBare roles={['ADMIN', 'SENIOR']}><InvoicePrintPage /></ProtectedBare>} />

      {/* Employee appraisal scorecard — viewable by all (reached via drilldown) */}
      {/* Full A-to-Z employee profile — admin-only for now ("visible only for them"). */}
      <Route path="/employees/:id" element={<Protected roles={['ADMIN']}><EmployeeProfilePage /></Protected>} />

      {/* The four functional areas — all roles may view (edit gated per page + API) */}
      <Route path="/log" element={<Protected><LogEvaluationPage /></Protected>} />
      <Route path="/rubric" element={<Protected><RubricPage /></Protected>} />
      <Route path="/reports" element={<Protected><ReportsPage /></Protected>} />

      {/* Operations platform — all roles may view; create/approve gated per page + API */}
      <Route path="/clock" element={<Protected><TimeClockPage /></Protected>} />
      <Route path="/leave" element={<Protected><LeavePage /></Protected>} />
      <Route path="/permission" element={<Protected><PermissionPage /></Protected>} />
      <Route path="/feedback" element={<Protected><FeedbackPage /></Protected>} />
      <Route path="/asker" element={<Protected><AskerPage /></Protected>} />
      <Route path="/kra" element={<Protected><KraPage /></Protected>} />
      <Route path="/goals" element={<Protected><GoalsPage /></Protected>} />
      <Route path="/stages" element={<Protected><StagesPage /></Protected>} />
      <Route path="/timelines" element={<Navigate to="/timelines/architecture" replace />} />
      <Route path="/timelines/architecture" element={<Protected><ArchitectureTimelinePage /></Protected>} />
      <Route path="/timelines/detailing" element={<Protected><DetailingTimelinePage /></Protected>} />
      <Route path="/timelines/:team/member/:name" element={<Protected><MemberDetailPage /></Protected>} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
