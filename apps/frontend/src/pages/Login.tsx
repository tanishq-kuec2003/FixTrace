import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';
import type { AuthUser } from '../context/AuthContext';

type LoginMode = 'STAFF' | 'CLIENT';
type OtpStep = 'PHONE' | 'OTP';

function resolveRedirectTarget(
  loggedInUser: AuthUser | null,
  requestedFrom?: string
): string {
  if (!loggedInUser) return '/dashboard';
  const roleHome = getRoleHome(loggedInUser.orgRole);
  if (!requestedFrom) return roleHome;

  // Prevent tenants from bouncing into staff-only routes after login
  if (
    loggedInUser.orgRole === 'TENANT' &&
    !requestedFrom.startsWith('/work-orders/') &&
    !requestedFrom.startsWith('/report/') &&
    requestedFrom !== '/tenant' &&
    requestedFrom !== '/profile'
  ) {
    return roleHome;
  }

  return requestedFrom;
}

export default function Login() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, login } = useAuth();

  const requestedFrom = (location.state as { from?: string } | null)?.from;
  const modeParam = searchParams.get('mode');

  const [mode, setMode] = useState<LoginMode>(
    modeParam === 'client' ? 'CLIENT' : 'STAFF'
  );

  // Staff (Email + Password) state
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  // Client / Tenant (Mobile OTP) state
  const [otpStep, setOtpStep] = useState<OtpStep>('PHONE');
  const [phone, setPhone] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  // Shared UI state
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  // Keep tab synced if URL query changes (e.g. /login?mode=client)
  useEffect(() => {
    setMode(modeParam === 'client' ? 'CLIENT' : 'STAFF');
    setError('');
    setInfo('');
  }, [modeParam]);

  // 1-second countdown for OTP resend button
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (user) {
    return <Navigate to={resolveRedirectTarget(user, requestedFrom)} replace />;
  }

  const switchMode = (nextMode: LoginMode) => {
    if (nextMode === mode) return;
    setMode(nextMode);
    setError('');
    setInfo('');
    const nextParams = new URLSearchParams(searchParams);
    if (nextMode === 'CLIENT') {
      nextParams.set('mode', 'client');
    } else {
      nextParams.delete('mode');
    }
    setSearchParams(nextParams, { replace: true });
  };

  const handleStaffLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const response = await api.post('/auth/login', {
        email: email.trim(),
        password,
      });

      const loggedInUser = await login(response.data.token);
      navigate(resolveRedirectTarget(loggedInUser, requestedFrom), { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Login failed. Please check your credentials.');
      setLoading(false);
    }
  };

  const handleRequestOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const targetPhone =
        otpStep === 'OTP' && normalizedPhone ? normalizedPhone : phone.trim();
      const res = await api.post('/auth/otp/request', { phone: targetPhone });
      setNormalizedPhone(res.data.phone);
      setOtpStep('OTP');
      setCooldown(60);
      setInfo(
        `6-digit OTP sent to ${res.data.phone}. In local dev, check the backend terminal.`
      );
    } catch (err: any) {
      if (err.response?.status === 429 && err.response?.data?.retryAfter) {
        setCooldown(err.response.data.retryAfter);
      }
      setError(err.response?.data?.message || 'Failed to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const res = await api.post('/auth/otp/verify', {
        phone: normalizedPhone || phone.trim(),
        code: otpCode.trim(),
      });

      const loggedInUser = await login(res.data.token);
      if (res.data.needsProfile) {
        navigate('/profile?setup=1', { replace: true });
      } else {
        navigate(resolveRedirectTarget(loggedInUser, requestedFrom), { replace: true });
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'OTP verification failed.');
      setLoading(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '10px',
    border: '1px solid #ccc',
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
  };

  const getTabStyle = (tabMode: LoginMode) => {
    const active = mode === tabMode;
    return {
      flex: 1,
      padding: '10px 12px',
      border: 'none',
      borderRadius: '6px',
      cursor: 'pointer',
      fontWeight: 'bold' as const,
      fontSize: '14px',
      backgroundColor: active ? '#ffffff' : 'transparent',
      color: active ? (tabMode === 'CLIENT' ? '#198754' : '#0056b3') : '#555',
      boxShadow: active ? '0 1px 3px rgba(0,0,0,0.12)' : 'none',
    };
  };

  return (
    <div style={{ maxWidth: '430px', margin: '80px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '10px', fontFamily: 'sans-serif', boxShadow: '0 2px 8px rgba(0,0,0,0.05)' }}>
      <h2 style={{ textAlign: 'center', margin: '0 0 6px 0' }}>Sign in to FixTrace</h2>
      <p style={{ textAlign: 'center', fontSize: '13px', color: '#666', margin: '0 0 20px 0' }}>
        {mode === 'STAFF'
          ? 'Managers, Technicians & Staff — sign in with email'
          : 'Clients & Tenants — sign in with mobile OTP'}
      </p>

      {/* Account Type Toggle */}
      <div
        role="tablist"
        aria-label="Login type"
        style={{
          display: 'flex',
          gap: '4px',
          padding: '4px',
          backgroundColor: '#f1f3f5',
          borderRadius: '8px',
          marginBottom: '20px',
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'STAFF'}
          onClick={() => switchMode('STAFF')}
          style={getTabStyle('STAFF')}
        >
          Staff Login
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'CLIENT'}
          onClick={() => switchMode('CLIENT')}
          style={getTabStyle('CLIENT')}
        >
          Client / Tenant OTP
        </button>
      </div>

      {error && (
        <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px', borderRadius: '4px', marginBottom: '15px', fontSize: '13px' }}>
          {error}
        </div>
      )}

      {info && (
        <div style={{ backgroundColor: '#e7f1ff', color: '#004085', padding: '10px', borderRadius: '4px', marginBottom: '15px', fontSize: '13px' }}>
          {info}
        </div>
      )}

      {mode === 'STAFF' ? (
        <>
          <form onSubmit={handleStaffLogin} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '13px' }}>
                Email Address
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@company.com"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '5px', fontWeight: 'bold', fontSize: '13px' }}>
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              style={{ padding: '12px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold', marginTop: '4px' }}
            >
              {loading ? 'Signing in...' : 'Sign In as Staff'}
            </button>
          </form>

          <p style={{ margin: '18px 0 0 0', fontSize: '13px', textAlign: 'center', color: '#555' }}>
            New organization? <Link to="/register">Create an account</Link>
          </p>
        </>
      ) : otpStep === 'PHONE' ? (
        <form onSubmit={handleRequestOtp} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px', fontSize: '13px' }}>
              Registered Mobile Number
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              required
              placeholder="e.g., 9876543210 or +919876543210"
              style={inputStyle}
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{ padding: '12px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
          >
            {loading ? 'Sending OTP...' : 'Send OTP'}
          </button>

          <p style={{ fontSize: '12px', color: '#666', margin: 0, textAlign: 'center' }}>
            First time reporting a fault? Scan the equipment QR code first to link your mobile number to that organization.
          </p>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ fontSize: '13px', color: '#555' }}>
            Number: <strong>{normalizedPhone}</strong>{' '}
            <button
              type="button"
              onClick={() => {
                setOtpStep('PHONE');
                setOtpCode('');
                setError('');
                setInfo('');
              }}
              style={{ background: 'none', border: 'none', color: '#0056b3', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: '12px' }}
            >
              Change
            </button>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px', fontSize: '13px' }}>
              Enter 6-Digit OTP
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={otpCode}
              onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              required
              placeholder="123456"
              style={{ ...inputStyle, letterSpacing: '4px', fontSize: '18px', textAlign: 'center' }}
            />
          </div>

          <button
            type="submit"
            disabled={loading || otpCode.length !== 6}
            style={{ padding: '12px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
          >
            {loading ? 'Verifying...' : 'Verify & Sign In'}
          </button>

          <button
            type="button"
            disabled={cooldown > 0 || loading}
            onClick={() => handleRequestOtp()}
            style={{
              padding: '8px',
              backgroundColor: 'transparent',
              color: cooldown > 0 ? '#888' : '#0056b3',
              border: '1px solid #ccc',
              borderRadius: '4px',
              cursor: cooldown > 0 ? 'not-allowed' : 'pointer',
              fontSize: '13px',
            }}
          >
            {cooldown > 0 ? `Resend OTP in ${cooldown}s` : 'Resend OTP'}
          </button>
        </form>
      )}
    </div>
  );
}