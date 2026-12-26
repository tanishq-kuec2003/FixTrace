import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, getRoleHome, useAuth } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import PublicReport from './pages/PublicReport';
import TenantHome from './pages/TenantHome';
import TechnicianHome from './pages/TechnicianHome';
import Profile from './pages/Profile';
import Dashboard from './pages/Dashboard';
import AddAsset from './pages/AddAsset';
import EditAsset from './pages/EditAsset';
import AssetDetails from './pages/AssetDetails';
import Team from './pages/Team';
import Infrastructure from './pages/Infrastructure';
import QrRedirect from './pages/QrRedirect';
import WorkOrders from './pages/WorkOrders';
import ReportFault from './pages/ReportFault';
import WorkOrderDetails from './pages/WorkOrderDetails';
import Analytics from './pages/Analytics';
import AuditLogs from './pages/AuditLogs';
import AssetPassport from './pages/AssetPassport';

function HomeRedirect() {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', textAlign: 'center' }}>
        Loading session...
      </div>
    );
  }
  return <Navigate to={user ? getRoleHome(user.orgRole) : '/login'} replace />;
}

const STAFF_ROLES = ['ADMIN', 'FACILITY_MANAGER', 'TECHNICIAN', 'VIEWER'] as const;

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public auth & QR reporting routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />
          <Route path="/tenant-login" element={<Navigate to="/login?mode=client" replace />} />
          <Route path="/report/:qrCodeId" element={<PublicReport />} />

          {/* Shared Profile route (all authenticated roles) */}
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Profile />
              </ProtectedRoute>
            }
          />

          {/* Role-specific home portals */}
          <Route
            path="/tenant"
            element={
              <ProtectedRoute allowedRoles={['TENANT']}>
                <TenantHome />
              </ProtectedRoute>
            }
          />

          <Route
            path="/worker"
            element={
              <ProtectedRoute allowedRoles={['TECHNICIAN']}>
                <TechnicianHome />
              </ProtectedRoute>
            }
          />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          {/* Work order detail is accessible to TENANT (backend restricts to own reports) */}
          <Route
            path="/work-orders/:id"
            element={
              <ProtectedRoute>
                <WorkOrderDetails />
              </ProtectedRoute>
            }
          />

          {/* Staff-only work order queue & reporting */}
          <Route
            path="/work-orders"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <WorkOrders />
              </ProtectedRoute>
            }
          />

          <Route
            path="/work-orders/new"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <ReportFault />
              </ProtectedRoute>
            }
          />

          {/* Staff-only asset views */}
          <Route
            path="/assets/:id"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <AssetDetails />
              </ProtectedRoute>
            }
          />

          <Route
            path="/assets/:id/passport"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <AssetPassport />
              </ProtectedRoute>
            }
          />

          <Route
            path="/qr/:qrCodeId"
            element={
              <ProtectedRoute allowedRoles={[...STAFF_ROLES]}>
                <QrRedirect />
              </ProtectedRoute>
            }
          />

          {/* Manager & Admin routes */}
          <Route
            path="/add-asset"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <AddAsset />
              </ProtectedRoute>
            }
          />

          <Route
            path="/edit-asset/:id"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <EditAsset />
              </ProtectedRoute>
            }
          />

          <Route
            path="/infrastructure"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <Infrastructure />
              </ProtectedRoute>
            }
          />

          <Route
            path="/team"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <Team />
              </ProtectedRoute>
            }
          />
          <Route
            path="/analytics"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <Analytics />
              </ProtectedRoute>
            }
          />

          <Route
            path="/audit-logs"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <AuditLogs />
              </ProtectedRoute>
            }
          />

          <Route path="/" element={<HomeRedirect />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;