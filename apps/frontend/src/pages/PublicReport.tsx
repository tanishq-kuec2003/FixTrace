import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';
import type { AssetStatus } from '../types/asset';
import { WORK_ORDER_PRIORITIES } from '../types/workOrder';
import type { WorkOrderPriority } from '../types/workOrder';

interface PublicAssetLabel {
  qrCodeId: string;
  name: string;
  category: string;
  status: AssetStatus;
  organizationName: string;
  locationName: string | null;
  departmentName: string | null;
}

export default function PublicReport() {
  const { qrCodeId } = useParams<{ qrCodeId: string }>();
  const navigate = useNavigate();
  const { user, login, logout } = useAuth();

  const [assetLabel, setAssetLabel] = useState<PublicAssetLabel | null>(null);
  const [loadingLabel, setLoadingLabel] = useState(true);
  const [labelError, setLabelError] = useState('');

  // OTP verification state (when signed out)
  const [otpStep, setOtpStep] = useState<'PHONE' | 'OTP'>('PHONE');
  const [phone, setPhone] = useState('');
  const [normalizedPhone, setNormalizedPhone] = useState('');
  const [code, setCode] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpInfo, setOtpInfo] = useState('');

  // Verified UUID returned by /auth/otp/verify (optional fallback to qrCodeId)
  const [verifiedAssetId, setVerifiedAssetId] = useState<string | null>(null);

  // Fault report form state
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<WorkOrderPriority>('MEDIUM');
  const [faultCategory, setFaultCategory] = useState('');
  const [evidenceText, setEvidenceText] = useState('');
  const [submittingReport, setSubmittingReport] = useState(false);
  const [reportError, setReportError] = useState('');
  const [crossOrgError, setCrossOrgError] = useState(false);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  useEffect(() => {
    if (!qrCodeId) {
      setLabelError('Invalid QR code link.');
      setLoadingLabel(false);
      return;
    }

    let cancelled = false;

    const loadLabel = async () => {
      try {
        setLabelError('');
        const res = await api.get<PublicAssetLabel>(`/public/assets/qr/${qrCodeId}`);
        if (!cancelled) setAssetLabel(res.data);
      } catch (err: any) {
        if (!cancelled) {
          setLabelError(
            err.response?.data?.message || 'No equipment found for this QR code.'
          );
        }
      } finally {
        if (!cancelled) setLoadingLabel(false);
      }
    };

    loadLabel();

    return () => {
      cancelled = true;
    };
  }, [qrCodeId]);

  const handleRequestOtp = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setOtpError('');
    setOtpInfo('');
    setOtpBusy(true);

    try {
      const targetPhone = otpStep === 'OTP' && normalizedPhone ? normalizedPhone : phone.trim();
      const res = await api.post('/auth/otp/request', { phone: targetPhone });
      setNormalizedPhone(res.data.phone);
      setOtpStep('OTP');
      setCooldown(60);
      setOtpInfo(`OTP sent to ${res.data.phone}. In local dev, check the backend terminal.`);
    } catch (err: any) {
      if (err.response?.status === 429 && err.response?.data?.retryAfter) {
        setCooldown(err.response.data.retryAfter);
      }
      setOtpError(err.response?.data?.message || 'Failed to send OTP.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    if (!qrCodeId) return;

    setOtpError('');
    setOtpInfo('');
    setOtpBusy(true);

    try {
      const res = await api.post('/auth/otp/verify', {
        phone: normalizedPhone || phone.trim(),
        code: code.trim(),
        qrCodeId,
        ...(firstName.trim() ? { firstName: firstName.trim() } : {}),
        ...(lastName.trim() ? { lastName: lastName.trim() } : {}),
      });

      if (res.data.assetId) {
        setVerifiedAssetId(res.data.assetId);
      }
      setCrossOrgError(false);
      await login(res.data.token);
    } catch (err: any) {
      setOtpError(err.response?.data?.message || 'Invalid OTP. Please try again.');
    } finally {
      setOtpBusy(false);
    }
  };

  const handleSubmitReport = async (e: FormEvent) => {
    e.preventDefault();
    if (!qrCodeId) return;

    setReportError('');
    setCrossOrgError(false);
    setSubmittingReport(true);

    const evidenceUrls = evidenceText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    try {
      const res = await api.post('/work-orders', {
        ...(verifiedAssetId ? { assetId: verifiedAssetId } : { qrCodeId }),
        title: title.trim(),
        description: description.trim(),
        priority,
        faultCategory: faultCategory.trim() || null,
        evidenceUrls,
      });

      navigate(`/work-orders/${res.data.id}`, { replace: true });
    } catch (err: any) {
      if (err.response?.status === 404) {
        setCrossOrgError(true);
      }
      setReportError(err.response?.data?.message || 'Failed to submit fault report.');
      setSubmittingReport(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '10px',
    border: '1px solid #ccc',
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
  };

  if (loadingLabel) {
    return (
      <div style={{ maxWidth: '520px', margin: '60px auto', padding: '24px', fontFamily: 'sans-serif', textAlign: 'center' }}>
        Loading equipment details...
      </div>
    );
  }

  if (labelError || !assetLabel) {
    return (
      <div style={{ maxWidth: '520px', margin: '60px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '8px', fontFamily: 'sans-serif', textAlign: 'center' }}>
        <h2 style={{ color: '#dc3545', marginTop: 0 }}>QR Code Not Found</h2>
        <p style={{ color: '#555' }}>{labelError}</p>
        <Link to={user ? getRoleHome(user.orgRole) : '/tenant-login'}>Go to Home</Link>
      </div>
    );
  }

  const isRetired = assetLabel.status === 'RETIRED';
  const isStaff = Boolean(user && user.orgRole !== 'TENANT');

  return (
    <div style={{ maxWidth: '580px', margin: '40px auto', padding: '24px', fontFamily: 'sans-serif' }}>
      {/* Safe Public Equipment Label Card */}
      <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px', backgroundColor: '#f8f9fa', marginBottom: '20px' }}>
        <div style={{ fontSize: '12px', color: '#666', fontWeight: 'bold', marginBottom: '4px' }}>
          {assetLabel.organizationName} • FixTrace Equipment Report
        </div>
        <h2 style={{ margin: '0 0 8px 0', color: '#222' }}>{assetLabel.name}</h2>
        <div style={{ fontSize: '13px', color: '#555', display: 'flex', flexWrap: 'wrap', gap: '8px 16px' }}>
          <span><strong>Category:</strong> {assetLabel.category}</span>
          <span><strong>Status:</strong> {assetLabel.status}</span>
          {assetLabel.locationName && (
            <span><strong>Location:</strong> {assetLabel.locationName}</span>
          )}
          {assetLabel.departmentName && (
            <span><strong>Dept:</strong> {assetLabel.departmentName}</span>
          )}
        </div>
      </div>

      {/* Staff Shortcut Banner */}
      {isStaff && user && (
        <div style={{ border: '1px solid #b6d4fe', backgroundColor: '#cfe2ff', color: '#084298', borderRadius: '8px', padding: '14px 16px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <div style={{ fontSize: '13px' }}>
            Signed in as staff: <strong>{user.firstName} {user.lastName}</strong> ({user.orgRole})
          </div>
          <button
            type="button"
            onClick={() => navigate(`/qr/${assetLabel.qrCodeId}`)}
            style={{ padding: '7px 12px', backgroundColor: '#0d6efd', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
          >
            Open Full Asset Details
          </button>
        </div>
      )}

      {isRetired ? (
        <div style={{ border: '1px solid #d6d8db', backgroundColor: '#e2e3e5', color: '#383d41', padding: '20px', borderRadius: '8px', textAlign: 'center' }}>
          <h3 style={{ marginTop: 0 }}>Equipment Retired</h3>
          <p style={{ marginBottom: 0 }}>
            This asset is marked as <strong>RETIRED</strong> and cannot accept new fault reports.
          </p>
        </div>
      ) : !user ? (
        /* Step 1 & 2: Mobile OTP Verification before reporting */
        <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '22px' }}>
          <h3 style={{ marginTop: 0 }}>Verify Mobile Number to Report Fault</h3>
          <p style={{ fontSize: '13px', color: '#666', marginTop: 0 }}>
            We verify your mobile number with a one-time password to prevent fake reports and keep you updated on repairs.
          </p>

          {otpError && (
            <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px', borderRadius: '4px', marginBottom: '12px', fontSize: '13px' }}>
              {otpError}
            </div>
          )}
          {otpInfo && (
            <div style={{ backgroundColor: '#e7f1ff', color: '#004085', padding: '10px', borderRadius: '4px', marginBottom: '12px', fontSize: '13px' }}>
              {otpInfo}
            </div>
          )}

          {otpStep === 'PHONE' ? (
            <form onSubmit={handleRequestOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                  Mobile Number *
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  placeholder="9876543210 or +919876543210"
                  style={inputStyle}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                    First Name (for new users)
                  </label>
                  <input
                    type="text"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="Optional"
                    style={inputStyle}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                    Last Name
                  </label>
                  <input
                    type="text"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="Optional"
                    style={inputStyle}
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={otpBusy}
                style={{ padding: '11px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                {otpBusy ? 'Sending OTP...' : 'Send Verification OTP'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ fontSize: '13px', color: '#555' }}>
                OTP sent to <strong>{normalizedPhone}</strong>{' '}
                <button
                  type="button"
                  onClick={() => {
                    setOtpStep('PHONE');
                    setCode('');
                    setOtpError('');
                    setOtpInfo('');
                  }}
                  style={{ background: 'none', border: 'none', color: '#0056b3', cursor: 'pointer', padding: 0, textDecoration: 'underline', fontSize: '12px' }}
                >
                  Change number
                </button>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                  6-Digit OTP *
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
                disabled={otpBusy || code.length !== 6}
                style={{ padding: '11px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                {otpBusy ? 'Verifying...' : 'Verify & Continue to Report'}
              </button>

              <button
                type="button"
                disabled={cooldown > 0 || otpBusy}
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

          <p style={{ margin: '16px 0 0 0', fontSize: '12px', color: '#666', textAlign: 'center' }}>
            Maintenance staff or manager?{' '}
            <Link to="/login" state={{ from: `/qr/${assetLabel.qrCodeId}` }}>
              Staff Login
            </Link>
          </p>
        </div>
      ) : (
        /* Step 3: Authenticated Fault Report Form */
        <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '22px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
            <h3 style={{ margin: 0 }}>Report a Fault</h3>
            <span style={{ fontSize: '12px', color: '#555' }}>
              Reporter: <strong>{user.firstName} {user.lastName}</strong>{' '}
              <Link to={getRoleHome(user.orgRole)} style={{ marginLeft: '6px' }}>My Home</Link>
            </span>
          </div>

          {reportError && (
            <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px', borderRadius: '4px', marginBottom: '12px', fontSize: '13px' }}>
              <div>{reportError}</div>
              {crossOrgError && (
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    setCrossOrgError(false);
                    setReportError('');
                  }}
                  style={{ marginTop: '8px', padding: '5px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                >
                  Switch Account / Verify for This Building
                </button>
              )}
            </div>
          )}

          <form onSubmit={handleSubmitReport} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                What is wrong? (Title) *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                minLength={3}
                maxLength={150}
                placeholder="e.g., AC leaking water near desk 4"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                Description *
              </label>
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                required
                minLength={5}
                rows={4}
                placeholder="Describe what you observed, any sounds, smells, or error codes..."
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                  Urgency / Priority
                </label>
                <select
                  value={priority}
                  onChange={(e) => setPriority(e.target.value as WorkOrderPriority)}
                  style={inputStyle}
                >
                  {WORK_ORDER_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                  Fault Category (optional)
                </label>
                <input
                  type="text"
                  value={faultCategory}
                  onChange={(e) => setFaultCategory(e.target.value)}
                  placeholder="e.g., Plumbing, Electrical"
                  style={inputStyle}
                />
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>
                Photo / Evidence URLs (optional, one per line)
              </label>
              <textarea
                value={evidenceText}
                onChange={(e) => setEvidenceText(e.target.value)}
                rows={2}
                placeholder="https://example.com/photo.jpg"
                style={inputStyle}
              />
            </div>

            <button
              type="submit"
              disabled={submittingReport}
              style={{ padding: '12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '15px', fontWeight: 'bold' }}
            >
              {submittingReport ? 'Submitting Report...' : 'Submit Fault Report'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}