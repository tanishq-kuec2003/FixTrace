import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, Link, Navigate, useLocation } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const navigate = useNavigate();
  const location = useLocation();
  const { user, login } = useAuth();

  const requestedFrom = (location.state as { from?: string } | null)?.from;

  if (user) {
    return <Navigate to={requestedFrom || getRoleHome(user.orgRole)} replace />;
  }

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const response = await api.post('/auth/login', {
        email: email.trim(),
        password,
      });

      const loggedInUser = await login(response.data.token);
      const fallbackHome = loggedInUser ? getRoleHome(loggedInUser.orgRole) : '/dashboard';
      navigate(requestedFrom || fallbackHome, { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: '400px', margin: '80px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '8px', fontFamily: 'sans-serif' }}>
      <h2 style={{ textAlign: 'center', margin: '0 0 6px 0' }}>Sign in to FixTrace</h2>
      <p style={{ textAlign: 'center', fontSize: '13px', color: '#666', margin: '0 0 20px 0' }}>
        Manager, Technician & Staff Portal
      </p>

      {error && (
        <div style={{ backgroundColor: '#ffe6e6', color: '#d9534f', padding: '10px', borderRadius: '4px', marginBottom: '15px' }}>
          {error}
        </div>
      )}

      <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Email Address</label>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            placeholder="name@company.com"
            style={{ width: '100%', padding: '10px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
          />
        </div>

        <div>
          <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold' }}>Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            style={{ width: '100%', padding: '10px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          style={{ padding: '12px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '16px', marginTop: '6px' }}
        >
          {loading ? 'Signing in...' : 'Secure Login'}
        </button>
      </form>

      <div style={{ marginTop: '18px', fontSize: '13px', textAlign: 'center', display: 'flex', flexDirection: 'column', gap: '8px' }}>
        <div>
          Tenant or Client? <Link to="/tenant-login"><strong>Sign in with Mobile OTP</strong></Link>
        </div>
        <div>
          New organization? <Link to="/register">Create an account</Link>
        </div>
      </div>
    </div>
  );
}