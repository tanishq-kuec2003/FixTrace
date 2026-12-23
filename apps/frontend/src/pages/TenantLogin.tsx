import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';

export default function TenantLogin() {
  const { user, login } = useAuth();
  const navigate = useNavigate();

  const [step, setStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [phone, setPhone] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [code, setCode] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  if (user) {
    return <Navigate to={getRoleHome(user.orgRole)} replace />;
  }

  const handleRequestOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);

    try {
      const targetPhone = step === 'OTP' && normalizedPhone ? normalizedPhone : phone.trim();
      const res = await api.post('/auth/otp/request', { phone: targetPhone });
      setNormalizedPhone(res.data.phone);
      setStep('OTP');
      setCooldown(60);
      setInfo(`6-digit OTP sent to ${res.data.phone}. In local dev, check the backend terminal.`);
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
        code: code.trim(),
      });

      const loggedInUser = await login(res.data.token);
      if (res.data.needsProfile) {
        navigate('/profile?setup=1', { replace: true });
      } else {
        navigate(loggedInUser ? getRoleHome(loggedInUser.orgRole) : '/tenant', {
          replace: true,
        });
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

  return (
    <div style={{ maxWidth: '420px', margin: '80px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '8px', fontFamily: 'sans-serif' }}>
      <h2 style={{ textAlign: 'center', margin: '0 0 6px 0' }}>Tenant / Client Login</h2>
      <p style={{ textAlign: 'center', fontSize: '13px', color: '#666', margin: '0 0 20px 0' }}>
        Verify your mobile number with OTP to track your fault reports.
      </p>

      {error && (
        <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px', borderRadius: '4px', marginBottom: '14px', fontSize: '14px' }}>
          {error}
        </div>
      )}

      {info && (
        <div style={{ backgroundColor: '#e7f1ff', color: '#004085', padding: '10px', borderRadius: '4px', marginBottom: '14px', fontSize: '13px' }}>
          {info}
        </div>
      )}

      {step === 'PHONE' ? (
        <form onSubmit={handleRequestOtp} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>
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

          <p style={{ fontSize: '12px', color: '#666', margin: 0 }}>
            First time reporting? Scan the QR label on the equipment to register your number automatically.
          </p>
        </form>
      ) : (
        <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ fontSize: '13px', color: '#555' }}>
            Number: <strong>{normalizedPhone}</strong>{' '}
            <button
              type="button"
              onClick={() => {
                setStep('PHONE');
                setCode('');
                setError('');
                setInfo('');
              }}
              style={{ background: 'none', border: 'none', color: '#0056b3', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: '12px' }}
            >
              Change
            </button>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>
              Enter 6-Digit OTP
            </label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              required
              placeholder="123456"
              style={{ ...inputStyle, letterSpacing: '4px', fontSize: '18px', textAlign: 'center' }}
            />
          </div>

          <button
            type="submit"
            disabled={loading || code.length !== 6}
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

      <hr style={{ border: 'none', borderTop: '1px solid #eee', margin: '22px 0 14px 0' }} />

      <p style={{ margin: 0, fontSize: '13px', textAlign: 'center' }}>
        Manager, Technician, or Staff? <Link to="/login">Sign in with Email & Password</Link>
      </p>
    </div>
  );
}