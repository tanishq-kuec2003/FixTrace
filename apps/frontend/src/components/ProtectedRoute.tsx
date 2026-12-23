import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { getRoleHome, useAuth } from '../context/AuthContext';
import type { OrgRole } from '../context/AuthContext';

interface ProtectedRouteProps {
  children: ReactNode;
  allowedRoles?: OrgRole[];
}

export default function ProtectedRoute({ children, allowedRoles }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', textAlign: 'center' }}>
        Loading session...
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }

  if (allowedRoles && !allowedRoles.includes(user.orgRole)) {
    return <Navigate to={getRoleHome(user.orgRole)} replace />;
  }

  return <>{children}</>;
}