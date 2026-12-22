import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';

export default function QrRedirect() {
  const { qrCodeId } = useParams<{ qrCodeId: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [error, setError] = useState('');

  useEffect(() => {
    if (!qrCodeId) {
      navigate('/dashboard', { replace: true });
      return;
    }

    let cancelled = false;

    const resolveQr = async () => {
      try {
        const res = await api.get(`/assets/qr/${qrCodeId}`);
        if (!cancelled) {
          navigate(`/assets/${res.data.id}`, { replace: true, state: { asset: res.data } });
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login', { replace: true });
        } else {
          setError(
            err.response?.data?.message ||
              'Asset not found for this QR code in your organization.'
          );
        }
      }
    };

    resolveQr();

    return () => {
      cancelled = true;
    };
  }, [qrCodeId, logout, navigate]);

  return (
    <div style={{ padding: '60px 20px', fontFamily: 'sans-serif', textAlign: 'center', maxWidth: '500px', margin: '0 auto' }}>
      {error ? (
        <>
          <h2 style={{ color: '#dc3545' }}>QR Code Lookup Failed</h2>
          <p style={{ color: '#555', marginBottom: '20px' }}>{error}</p>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '10px 16px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Go to Dashboard
          </button>
        </>
      ) : (
        <p style={{ color: '#555' }}>Resolving equipment QR code...</p>
      )}
    </div>
  );
}