import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  formatUserName,
  getPriorityStyle,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrder } from '../types/workOrder';
import NotificationBell from '../components/NotificationBell';

const ACTIVE_STATUSES = new Set([
  'OPEN',
  'UNDER_REVIEW',
  'ASSIGNED',
  'IN_PROGRESS',
  'ON_HOLD',
]);

function extractQrCodeId(rawInput: string): string {
  const trimmed = rawInput.trim();
  const match = trimmed.match(/\/report\/([^/?#]+)/i) || trimmed.match(/\/qr\/([^/?#]+)/i);
  return match ? match[1] : trimmed;
}

export default function TenantHome() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [reports, setReports] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrInput, setQrInput] = useState('');

  useEffect(() => {
    let cancelled = false;

    const fetchMyReports = async () => {
      try {
        setError('');
        const res = await api.get<WorkOrder[]>('/work-orders');
        if (!cancelled) {
          setReports(res.data);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/tenant-login');
        } else {
          setError(err.response?.data?.message || 'Failed to load your reports.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMyReports();

    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  const handleOpenQr = (e: FormEvent) => {
    e.preventDefault();
    const extracted = extractQrCodeId(qrInput);
    if (!extracted) return;
    navigate(`/report/${encodeURIComponent(extracted)}`);
  };

  const activeCount = reports.filter((r) => ACTIVE_STATUSES.has(r.status)).length;
  const resolvedCount = reports.filter((r) =>
    ['RESOLVED', 'VERIFIED', 'CLOSED'].includes(r.status)
  ).length;
  const rejectedCount = reports.filter((r) => r.status === 'REJECTED').length;

  return (
    <div style={{ padding: '36px 24px', fontFamily: 'sans-serif', maxWidth: '960px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '20px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>My Fault Reports</h2>
          <div style={{ fontSize: '13px', color: '#555' }}>
            {user?.organizationName} •{' '}
            <strong>{user?.firstName} {user?.lastName}</strong>
            {user?.phone && (
              <span style={{ marginLeft: '8px', padding: '2px 8px', borderRadius: '4px', backgroundColor: '#d4edda', color: '#155724', fontSize: '11px', fontWeight: 'bold' }}>
                Verified {user.phone}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px' }}>
          <NotificationBell />
          <button
            onClick={() => navigate('/profile')}
            style={{ padding: '8px 14px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Profile
          </button>
          <button
            onClick={() => {
              logout();
              navigate('/tenant-login');
            }}
            style={{ padding: '8px 14px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Logout
          </button>
        </div>
      </div>

      {/* Incomplete Name Prompt */}
      {user?.firstName === 'Tenant' && (
        <div style={{ backgroundColor: '#fff3cd', border: '1px solid #ffeeba', color: '#856404', padding: '12px 16px', borderRadius: '6px', marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ fontSize: '14px' }}>
            Add your real name so facility managers know who submitted each report.
          </span>
          <button
            onClick={() => navigate('/profile?setup=1')}
            style={{ padding: '6px 12px', backgroundColor: '#856404', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
          >
            Complete Profile
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>Total Submitted</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#333' }}>{reports.length}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
          <div style={{ fontSize: '12px', color: '#856404' }}>Active (Max 5)</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#856404' }}>{activeCount} / 5</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #c3e6cb', backgroundColor: '#d4edda' }}>
          <div style={{ fontSize: '12px', color: '#155724' }}>Resolved / Closed</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#155724' }}>{resolvedCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #d6d8db', backgroundColor: '#e2e3e5' }}>
          <div style={{ fontSize: '12px', color: '#383d41' }}>Rejected</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#383d41' }}>{rejectedCount}</div>
        </div>
      </div>

      {/* Report New Issue via QR Code / Link */}
      <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '18px 20px', marginBottom: '24px', backgroundColor: '#fff' }}>
        <h3 style={{ margin: '0 0 6px 0' }}>Report a New Equipment Fault</h3>
        <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: '#666' }}>
          Scan the QR label on the machine with your phone camera, or paste the QR code ID / report link below.
        </p>
        <form onSubmit={handleOpenQr} style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <input
            type="text"
            value={qrInput}
            onChange={(e) => setQrInput(e.target.value)}
            required
            placeholder="Paste equipment QR link or QR Code ID..."
            style={{ flex: '1 1 260px', padding: '10px', border: '1px solid #ccc', borderRadius: '4px' }}
          />
          <button
            type="submit"
            style={{ padding: '10px 18px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            Open Fault Form
          </button>
        </form>
      </div>

      {error && <p style={{ color: '#dc3545' }}>{error}</p>}

      {/* Report History */}
      <h3>Submitted Reports ({reports.length})</h3>
      {loading ? (
        <p>Loading your reports...</p>
      ) : reports.length === 0 ? (
        <div style={{ padding: '28px', border: '1px dashed #ccc', borderRadius: '8px', textAlign: 'center', color: '#666' }}>
          You have not reported any faults yet.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {reports.map((wo) => (
            <div
              key={wo.id}
              onClick={() => navigate(`/work-orders/${wo.id}`)}
              style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '16px 18px', cursor: 'pointer', backgroundColor: '#fff' }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                <strong style={{ fontSize: '15px', color: '#222' }}>{wo.title}</strong>
                <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                  <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                    {wo.priority}
                  </span>
                  <span style={{ padding: '3px 10px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                    {wo.status}
                  </span>
                </div>
              </div>

              <div style={{ fontSize: '13px', color: '#555', marginBottom: '6px' }}>
                <strong>Equipment:</strong> {wo.asset.name}
                {wo.asset.location ? ` (${wo.asset.location.name})` : ''}
              </div>

              {wo.resolutionNotes && (
                <div style={{ fontSize: '13px', color: '#0c5460', backgroundColor: '#d1ecf1', padding: '6px 10px', borderRadius: '4px', marginBottom: '6px' }}>
                  <strong>Resolution:</strong> {wo.resolutionNotes}
                </div>
              )}

              <div style={{ fontSize: '12px', color: '#777', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '6px' }}>
                <span>Technician: {formatUserName(wo.assignedTechnician)}</span>
                <span>
                  {wo._count?.updates ?? 0} update(s) • Submitted {new Date(wo.createdAt).toLocaleString()}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}