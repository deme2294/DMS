import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { resolveRoleRedirect } from './utils/redirectUtils';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import { SocketProvider } from './context/SocketContext';
import { AlertProvider } from './context/AlertContext';
import MainLayout from './layouts/MainLayout';
import AdminLayout from './layouts/AdminLayout';
import CeoLayout from './layouts/CeoLayout';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Authentication/Login';

const TicketList = lazy(() => import('./pages/Tickets/TicketList'));
const TicketCreate = lazy(() => import('./pages/Tickets/TicketCreate'));
const TicketDetail = lazy(() => import('./pages/Tickets/TicketDetail'));
const TicketDuplicateHub = lazy(() =>
  import('./pages/Tickets/TicketDuplicateHub').then((m) => ({ default: m.TicketDuplicateHub }))
);
const TrackTicket = lazy(() => import('./pages/Tickets/TrackTicket'));
const TenantList = lazy(() => import('./pages/Tenants/TenantList'));
const TenantCreate = lazy(() => import('./pages/Tenants/TenantCreate'));
const TenantDetail = lazy(() => import('./pages/Tenants/TenantDetail'));
const TenantEdit = lazy(() => import('./pages/Tenants/TenantEdit'));
const UserList = lazy(() => import('./pages/Users/UserList'));
const UserCreate = lazy(() => import('./pages/Users/UserCreate'));
const UserEdit = lazy(() => import('./pages/Users/UserEdit'));
const DepartmentList = lazy(() => import('./pages/Departments/DepartmentList'));
const DepartmentCreate = lazy(() => import('./pages/Departments/DepartmentCreate'));
const DepartmentEdit = lazy(() => import('./pages/Departments/DepartmentEdit'));
const MatrixView = lazy(() => import('./pages/Matrix/MatrixView'));
const ManagerDepartmentList = lazy(() => import('./pages/Departments/ManagerDepartmentList'));
const ManagerDepartmentCreate = lazy(() => import('./pages/Departments/ManagerDepartmentCreate'));
const ManagerDepartmentEdit = lazy(() => import('./pages/Departments/ManagerDepartmentEdit'));
const ManagerMatrixView = lazy(() => import('./pages/Matrix/ManagerMatrixView'));
const NoticesList = lazy(() => import('./pages/Notices/NoticesList'));
const NoticesCreate = lazy(() => import('./pages/Notices/NoticesCreate'));
const NoticesEdit = lazy(() => import('./pages/Notices/NoticesEdit'));
const KnowledgeList = lazy(() => import('./pages/Knowledge/KnowledgeList'));
const KnowledgeCreate = lazy(() => import('./pages/Knowledge/KnowledgeCreate'));
const KnowledgeEdit = lazy(() => import('./pages/Knowledge/KnowledgeEdit'));
const KnowledgeArticleView = lazy(() => import('./pages/Knowledge/KnowledgeArticleView'));
const KnowledgeApproval = lazy(() => import('./pages/Knowledge/KnowledgeApproval'));
const KnowledgeCategories = lazy(() => import('./pages/Knowledge/KnowledgeCategories'));
const KnowledgeVersions = lazy(() => import('./pages/Knowledge/KnowledgeVersions'));
const KnowledgeMyArticles = lazy(() => import('./pages/Knowledge/KnowledgeMyArticles'));
const KnowledgeStatistics = lazy(() => import('./pages/Knowledge/KnowledgeStatistics'));
const FeedbackList = lazy(() => import('./pages/Feedback/FeedbackList'));
const FeedbackDetail = lazy(() => import('./pages/Feedback/FeedbackDetail'));
const FeedbackCreate = lazy(() => import('./pages/Feedback/FeedbackCreate'));
const Reports = lazy(() => import('./pages/Reports/Reports'));
const Audit = lazy(() => import('./pages/Audit/Audit'));
const TicketCategories = lazy(() => import('./pages/TicketCategories/TicketCategories'));
const AdminDashboard = lazy(() => import('./pages/Dashboard/AdminDashboard'));
const AdminAnalytics = lazy(() => import('./pages/Analytics/AdminAnalytics'));
const ManagerDashboard = lazy(() => import('./pages/Dashboard/ManagerDashboard'));
const StaffDashboard = lazy(() => import('./pages/Dashboard/StaffDashboard'));
const TenantDashboard = lazy(() => import('./pages/Dashboard/TenantDashboard'));
const SLAPolicies = lazy(() => import('./pages/Dashboard/SLAPolicies'));
const CeoDashboard = lazy(() => import('./pages/Dashboard/CeoDashboard'));
const CeoAnalytics = lazy(() => import('./pages/Dashboard/CeoAnalytics'));
const CeoApprovals = lazy(() => import('./pages/Dashboard/CeoApprovals'));
const CeoUserList = lazy(() => import('./pages/Users/CeoUserList'));
const CeoUserCreate = lazy(() => import('./pages/Users/CeoUserCreate'));
const CeoUserEdit = lazy(() => import('./pages/Users/CeoUserEdit'));
const CeoTenantList = lazy(() => import('./pages/Tenants/CeoTenantList'));
const CeoTenantCreate = lazy(() => import('./pages/Tenants/CeoTenantCreate'));
const CeoTenantDetail = lazy(() => import('./pages/Tenants/CeoTenantDetail'));
const CeoTenantEdit = lazy(() => import('./pages/Tenants/CeoTenantEdit'));
const CeoDepartmentList = lazy(() => import('./pages/Departments/CeoDepartmentList'));
const CeoDepartmentCreate = lazy(() => import('./pages/Departments/CeoDepartmentCreate'));
const CeoDepartmentEdit = lazy(() => import('./pages/Departments/CeoDepartmentEdit'));
const CeoTicketList = lazy(() => import('./pages/Tickets/CeoTicketList'));
const CeoTicketDetail = lazy(() => import('./pages/Tickets/CeoTicketDetail'));
const CeoReports = lazy(() => import('./pages/Reports/CeoReports'));
const CeoNoticesList = lazy(() => import('./pages/Notices/CeoNoticesList'));
const CeoNoticesCreate = lazy(() => import('./pages/Notices/CeoNoticesCreate'));
const CeoNoticesEdit = lazy(() => import('./pages/Notices/CeoNoticesEdit'));
const MyProfile = lazy(() => import('./pages/Profiles/MyProfile'));
const ChatPage = lazy(() => import('./pages/Chat/ChatPage'));
const StaffNotices = lazy(() => import('./pages/Notices/StaffNotices'));
const ManagerNotices = lazy(() => import('./pages/Notices/ManagerNotices'));
const TenantNotices = lazy(() => import('./pages/Notices/TenantNotices'));
const NotificationsPage = lazy(() => import('./pages/Notifications/NotificationsPage'));

function PageRouteFallback() {
  return (
    <div style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-muted, #64748b)', fontSize: '0.95rem' }}>
      Loading view...
    </div>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <SocketProvider>
          <AlertProvider>
            <Suspense fallback={<PageRouteFallback />}>
              <Routes>
        <Route path="/" element={<Login />} />
        <Route path="/login" element={<Login />} />

        <Route element={<CeoLayout />}>
          <Route path="/ceo/dashboard" element={<ProtectedRoute roles={['ceo']}><CeoDashboard /></ProtectedRoute>} />
          <Route path="/ceo/analytics" element={<ProtectedRoute roles={['ceo']}><CeoAnalytics /></ProtectedRoute>} />
          <Route path="/ceo/approvals" element={<ProtectedRoute roles={['ceo']}><CeoApprovals /></ProtectedRoute>} />
          <Route path="/ceo/users" element={<ProtectedRoute roles={['ceo']}><CeoUserList /></ProtectedRoute>} />
          <Route path="/ceo/users/create" element={<ProtectedRoute roles={['ceo']}><CeoUserCreate /></ProtectedRoute>} />
          <Route path="/ceo/users/:id/edit" element={<ProtectedRoute roles={['ceo']}><CeoUserEdit /></ProtectedRoute>} />
          <Route path="/ceo/tenants" element={<ProtectedRoute roles={['ceo']}><CeoTenantList /></ProtectedRoute>} />
          <Route path="/ceo/tenants/create" element={<ProtectedRoute roles={['ceo']}><CeoTenantCreate /></ProtectedRoute>} />
          <Route path="/ceo/tenants/:id" element={<ProtectedRoute roles={['ceo']}><CeoTenantDetail /></ProtectedRoute>} />
          <Route path="/ceo/tenants/:id/edit" element={<ProtectedRoute roles={['ceo']}><CeoTenantEdit /></ProtectedRoute>} />
          <Route path="/ceo/departments" element={<ProtectedRoute roles={['ceo']}><CeoDepartmentList /></ProtectedRoute>} />
          <Route path="/ceo/departments/create" element={<ProtectedRoute roles={['ceo']}><CeoDepartmentCreate /></ProtectedRoute>} />
          <Route path="/ceo/departments/:id/edit" element={<ProtectedRoute roles={['ceo']}><CeoDepartmentEdit /></ProtectedRoute>} />
          <Route path="/ceo/tickets" element={<ProtectedRoute roles={['ceo']}><CeoTicketList /></ProtectedRoute>} />
          <Route path="/ceo/tickets/duplicates" element={<Navigate to="/ceo/tickets" replace />} />
          <Route path="/ceo/tickets/:id" element={<ProtectedRoute roles={['ceo']}><CeoTicketDetail /></ProtectedRoute>} />
          <Route path="/ceo/feedback" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/feedback/*" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/reports" element={<ProtectedRoute roles={['ceo']}><CeoReports /></ProtectedRoute>} />
          <Route path="/ceo/knowledge" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/knowledge/*" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/notices" element={<ProtectedRoute roles={['ceo']}><CeoNoticesList /></ProtectedRoute>} />
          <Route path="/ceo/notices/create" element={<ProtectedRoute roles={['ceo']}><CeoNoticesCreate /></ProtectedRoute>} />
          <Route path="/ceo/notices/:id/edit" element={<ProtectedRoute roles={['ceo']}><CeoNoticesEdit /></ProtectedRoute>} />
          <Route path="/ceo/audit" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/audit/*" element={<Navigate to="/ceo/dashboard" replace />} />
          <Route path="/ceo/chat" element={<ProtectedRoute roles={['ceo']}><ChatPage /></ProtectedRoute>} />
          <Route path="/ceo/notifications" element={<ProtectedRoute roles={['ceo']}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/ceo/profile" element={<ProtectedRoute roles={['ceo']}><MyProfile /></ProtectedRoute>} />
        </Route>

        <Route element={<AdminLayout />}>
          <Route path="/admin/dashboard" element={<ProtectedRoute roles={['admin']}><AdminDashboard /></ProtectedRoute>} />
          <Route path="/admin/analytics" element={<ProtectedRoute roles={['admin', 'manager']}><AdminAnalytics /></ProtectedRoute>} />
          <Route path="/admin/users" element={<ProtectedRoute roles={['admin']}><UserList /></ProtectedRoute>} />
          <Route path="/admin/users/create" element={<ProtectedRoute roles={['admin']}><UserCreate /></ProtectedRoute>} />
          <Route path="/admin/users/:id/edit" element={<ProtectedRoute roles={['admin']}><UserEdit /></ProtectedRoute>} />
          <Route path="/admin/tenants" element={<ProtectedRoute roles={['admin']}><TenantList /></ProtectedRoute>} />
          <Route path="/admin/tenants/create" element={<ProtectedRoute roles={['admin']}><TenantCreate /></ProtectedRoute>} />
          <Route path="/admin/tenants/:id" element={<ProtectedRoute roles={['admin']}><TenantDetail /></ProtectedRoute>} />
          <Route path="/admin/tenants/:id/edit" element={<ProtectedRoute roles={['admin']}><TenantEdit /></ProtectedRoute>} />
          <Route path="/admin/departments" element={<ProtectedRoute roles={['admin', 'manager']}><DepartmentList /></ProtectedRoute>} />
          <Route path="/admin/departments/create" element={<ProtectedRoute roles={['admin', 'manager']}><DepartmentCreate /></ProtectedRoute>} />
          <Route path="/admin/departments/:id/edit" element={<ProtectedRoute roles={['admin', 'manager']}><DepartmentEdit /></ProtectedRoute>} />
          <Route path="/admin/matrix" element={<ProtectedRoute roles={['admin']}><MatrixView /></ProtectedRoute>} />
          <Route path="/admin/tickets" element={<ProtectedRoute roles={['admin']}><TicketList /></ProtectedRoute>} />
          <Route path="/admin/tickets/duplicates" element={<ProtectedRoute roles={['admin']}><TicketDuplicateHub /></ProtectedRoute>} />
          <Route path="/admin/tickets/:id" element={<ProtectedRoute roles={['admin']}><TicketDetail /></ProtectedRoute>} />
          <Route path="/admin/notices" element={<ProtectedRoute roles={['admin']}><NoticesList /></ProtectedRoute>} />
          <Route path="/admin/notices/create" element={<ProtectedRoute roles={['admin']}><NoticesCreate /></ProtectedRoute>} />
          <Route path="/admin/notices/:id/edit" element={<ProtectedRoute roles={['admin']}><NoticesEdit /></ProtectedRoute>} />
          <Route path="/admin/knowledge" element={<ProtectedRoute roles={['admin', 'manager', 'staff']}><KnowledgeList /></ProtectedRoute>} />
          <Route path="/admin/knowledge/create" element={<ProtectedRoute roles={['admin', 'manager', 'staff']}><KnowledgeCreate /></ProtectedRoute>} />
          <Route path="/admin/knowledge/approval" element={<ProtectedRoute roles={['admin']}><KnowledgeApproval /></ProtectedRoute>} />
          <Route path="/admin/knowledge/categories" element={<ProtectedRoute roles={['admin']}><KnowledgeCategories /></ProtectedRoute>} />
          <Route path="/admin/knowledge/statistics" element={<ProtectedRoute roles={['admin']}><KnowledgeStatistics /></ProtectedRoute>} />
          <Route path="/admin/knowledge/my-articles" element={<ProtectedRoute roles={['admin', 'manager', 'staff']}><KnowledgeMyArticles /></ProtectedRoute>} />
          <Route path="/admin/knowledge/:id/edit" element={<ProtectedRoute roles={['admin', 'manager', 'staff']}><KnowledgeEdit /></ProtectedRoute>} />
          <Route path="/admin/knowledge/:id/versions" element={<ProtectedRoute roles={['admin', 'manager']}><KnowledgeVersions /></ProtectedRoute>} />
          <Route path="/admin/knowledge/:id" element={<ProtectedRoute roles={['admin', 'manager', 'staff']}><KnowledgeArticleView /></ProtectedRoute>} />
          <Route path="/admin/feedback" element={<ProtectedRoute roles={['admin']}><FeedbackList /></ProtectedRoute>} />
          <Route path="/admin/feedback/:id" element={<ProtectedRoute roles={['admin']}><FeedbackDetail /></ProtectedRoute>} />
          <Route path="/admin/reports" element={<ProtectedRoute roles={['admin']}><Reports /></ProtectedRoute>} />
          <Route path="/admin/audit" element={<ProtectedRoute roles={['admin']}><Audit /></ProtectedRoute>} />
          <Route path="/admin/ticket-categories" element={<ProtectedRoute roles={['admin', 'manager']}><TicketCategories /></ProtectedRoute>} />
          <Route path="/admin/sla" element={<ProtectedRoute roles={['admin', 'ceo']}><SLAPolicies /></ProtectedRoute>} />
          <Route path="/admin/chat" element={<ProtectedRoute roles={['admin']}><ChatPage /></ProtectedRoute>} />
          <Route path="/admin/notifications" element={<ProtectedRoute roles={['admin']}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/admin/profile" element={<ProtectedRoute roles={['admin']}><MyProfile /></ProtectedRoute>} />

          <Route path="/manager/dashboard" element={<ProtectedRoute roles={['manager']}><ManagerDashboard /></ProtectedRoute>} />
          <Route path="/manager/analytics" element={<ProtectedRoute roles={['manager', 'admin']}><AdminAnalytics isManagerView={true} /></ProtectedRoute>} />
          <Route path="/manager/departments" element={<ProtectedRoute roles={['manager']}><ManagerDepartmentList /></ProtectedRoute>} />
          <Route path="/manager/departments/:id/edit" element={<ProtectedRoute roles={['manager']}><ManagerDepartmentEdit /></ProtectedRoute>} />
          <Route path="/manager/matrix" element={<ProtectedRoute roles={['manager']}><ManagerMatrixView /></ProtectedRoute>} />
          <Route path="/manager/tickets" element={<ProtectedRoute roles={['manager']}><TicketList /></ProtectedRoute>} />
          <Route path="/manager/tickets/duplicates" element={<ProtectedRoute roles={['manager']}><TicketDuplicateHub /></ProtectedRoute>} />
          <Route path="/manager/tickets/:id" element={<ProtectedRoute roles={['manager']}><TicketDetail /></ProtectedRoute>} />
          <Route path="/manager/ticket-categories" element={<ProtectedRoute roles={['admin', 'manager']}><TicketCategories /></ProtectedRoute>} />
          <Route path="/manager/notices" element={<ProtectedRoute roles={['manager']}><ManagerNotices /></ProtectedRoute>} />
          <Route path="/manager/feedback" element={<ProtectedRoute roles={['manager']}><FeedbackList /></ProtectedRoute>} />
          <Route path="/manager/feedback/:id" element={<ProtectedRoute roles={['manager']}><FeedbackDetail /></ProtectedRoute>} />
          <Route path="/manager/knowledge" element={<ProtectedRoute roles={['manager']}><KnowledgeList /></ProtectedRoute>} />
          <Route path="/manager/knowledge/create" element={<ProtectedRoute roles={['manager']}><KnowledgeCreate /></ProtectedRoute>} />
          <Route path="/manager/knowledge/approval" element={<ProtectedRoute roles={['manager']}><KnowledgeApproval /></ProtectedRoute>} />
          <Route path="/manager/knowledge/my-articles" element={<ProtectedRoute roles={['manager']}><KnowledgeMyArticles /></ProtectedRoute>} />
          <Route path="/manager/knowledge/:id/edit" element={<ProtectedRoute roles={['manager']}><KnowledgeEdit /></ProtectedRoute>} />
          <Route path="/manager/knowledge/:id/versions" element={<ProtectedRoute roles={['manager']}><KnowledgeVersions /></ProtectedRoute>} />
          <Route path="/manager/knowledge/:id" element={<ProtectedRoute roles={['manager']}><KnowledgeArticleView /></ProtectedRoute>} />
          <Route path="/manager/reports" element={<ProtectedRoute roles={['manager']}><Reports /></ProtectedRoute>} />
          <Route path="/manager/chat" element={<ProtectedRoute roles={['manager']}><ChatPage /></ProtectedRoute>} />
          <Route path="/manager/notifications" element={<ProtectedRoute roles={['manager']}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/manager/profile" element={<ProtectedRoute roles={['manager']}><MyProfile /></ProtectedRoute>} />

          <Route path="/staff/dashboard" element={<ProtectedRoute roles={['staff']}><StaffDashboard /></ProtectedRoute>} />
          <Route path="/staff/tickets" element={<ProtectedRoute roles={['staff']}><TicketList /></ProtectedRoute>} />
          <Route path="/staff/tickets/:id" element={<ProtectedRoute roles={['staff']}><TicketDetail /></ProtectedRoute>} />
          <Route path="/staff/notices" element={<ProtectedRoute roles={['staff']}><StaffNotices /></ProtectedRoute>} />
          <Route path="/staff/feedback" element={<ProtectedRoute roles={['staff']}><FeedbackList /></ProtectedRoute>} />
          <Route path="/staff/feedback/:id" element={<ProtectedRoute roles={['staff']}><FeedbackDetail /></ProtectedRoute>} />
          <Route path="/staff/knowledge" element={<ProtectedRoute roles={['staff']}><KnowledgeList /></ProtectedRoute>} />
          <Route path="/staff/knowledge/create" element={<ProtectedRoute roles={['staff']}><KnowledgeCreate /></ProtectedRoute>} />
          <Route path="/staff/knowledge/my-articles" element={<ProtectedRoute roles={['staff']}><KnowledgeMyArticles /></ProtectedRoute>} />
          <Route path="/staff/knowledge/:id/edit" element={<ProtectedRoute roles={['staff']}><KnowledgeEdit /></ProtectedRoute>} />
          <Route path="/staff/knowledge/:id/versions" element={<ProtectedRoute roles={['staff']}><KnowledgeVersions /></ProtectedRoute>} />
          <Route path="/staff/knowledge/:id" element={<ProtectedRoute roles={['staff']}><KnowledgeArticleView /></ProtectedRoute>} />
          <Route path="/staff/chat" element={<ProtectedRoute roles={['staff']}><ChatPage /></ProtectedRoute>} />
          <Route path="/staff/notifications" element={<ProtectedRoute roles={['staff']}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/staff/profile" element={<ProtectedRoute roles={['staff']}><MyProfile /></ProtectedRoute>} />

          <Route path="/tenant/dashboard" element={<ProtectedRoute roles={['tenant']}><TenantDashboard /></ProtectedRoute>} />
          <Route path="/tenant/tickets" element={<ProtectedRoute roles={['tenant']}><TicketList /></ProtectedRoute>} />
          <Route path="/tenant/tickets/create" element={<ProtectedRoute roles={['tenant']}><TicketCreate /></ProtectedRoute>} />
          <Route path="/tenant/tickets/:id" element={<ProtectedRoute roles={['tenant']}><TicketDetail /></ProtectedRoute>} />
          <Route path="/tenant/knowledge" element={<ProtectedRoute roles={['tenant']}><KnowledgeList /></ProtectedRoute>} />
          <Route path="/tenant/knowledge/:id" element={<ProtectedRoute roles={['tenant']}><KnowledgeArticleView /></ProtectedRoute>} />
          <Route path="/tenant/feedback" element={<ProtectedRoute roles={['tenant']}><FeedbackList /></ProtectedRoute>} />
          <Route path="/tenant/feedback/create" element={<ProtectedRoute roles={['tenant']}><FeedbackCreate /></ProtectedRoute>} />
          <Route path="/tenant/feedback/:id" element={<ProtectedRoute roles={['tenant']}><FeedbackDetail /></ProtectedRoute>} />
          <Route path="/tenant/notices" element={<ProtectedRoute roles={['tenant']}><TenantNotices /></ProtectedRoute>} />
          <Route path="/tenant/chat" element={<ProtectedRoute roles={['tenant']}><ChatPage /></ProtectedRoute>} />
          <Route path="/tenant/notifications" element={<ProtectedRoute roles={['tenant']}><NotificationsPage /></ProtectedRoute>} />
          <Route path="/tenant/profile" element={<ProtectedRoute roles={['tenant']}><MyProfile /></ProtectedRoute>} />
        </Route>

        <Route element={<MainLayout />}>
          <Route path="/tickets/duplicates" element={<UniversalRedirect />} />
          <Route path="/tickets/:id" element={<UniversalRedirect />} />
          <Route path="/tickets" element={<UniversalRedirect />} />
          <Route path="/chat" element={<UniversalRedirect />} />
          <Route path="/knowledge" element={<UniversalRedirect />} />
          <Route path="/knowledge/:id" element={<UniversalRedirect />} />
          <Route path="/feedback" element={<UniversalRedirect />} />
          <Route path="/feedback/:id" element={<UniversalRedirect />} />
          <Route path="/notices" element={<UniversalRedirect />} />
          <Route path="/notifications" element={<UniversalRedirect />} />
          <Route path="/track" element={<TrackTicket />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
              </Routes>
            </Suspense>
          </AlertProvider>
        </SocketProvider>
      </ThemeProvider>
    </AuthProvider>
  );
}

function UniversalRedirect() {
  const location = useLocation();
  const { user, loading } = useAuth();
  if (loading) return null;
  const role = user?.role || localStorage.getItem('role') || 'tenant';
  const target = location.pathname + location.search + location.hash;
  const resolved = resolveRoleRedirect(target, role);
  return <Navigate to={resolved} replace />;
}
