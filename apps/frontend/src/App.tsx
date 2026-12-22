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
            path="/add-asset"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <AddAsset />
              </ProtectedRoute>
            }
          />

          <Route
            path="/edit-asset"
            element={
              <ProtectedRoute allowedRoles={['ADMIN', 'FACILITY_MANAGER']}>
                <EditAsset />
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