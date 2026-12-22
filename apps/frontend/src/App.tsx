import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import AddAsset from './pages/AddAsset';
import EditAsset from './pages/EditAsset';
import AssetDetails from './pages/AssetDetails';
import Team from './pages/Team';
import Infrastructure from './pages/Infrastructure';
import QrRedirect from './pages/QrRedirect';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route
            path="/dashboard"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          />

          <Route
            path="/assets/:id"
            element={
              <ProtectedRoute>
                <AssetDetails />
              </ProtectedRoute>
            }
          />

          <Route
            path="/qr/:qrCodeId"
            element={
              <ProtectedRoute>
                <QrRedirect />
              </ProtectedRoute>
            }
          />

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

          <Route path="/" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;