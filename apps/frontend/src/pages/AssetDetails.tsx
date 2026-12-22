import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';

type AssetStatus = 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'RETIRED';

interface Asset {
  id: string;
  name: string;
  status: AssetStatus;
  serialNumber?: string | null;
  category: string;
}

interface MaintenanceLog {
  id: string;
  title: string;
  notes: string | null;
  status: string;
  performedAt: string;
}

const LOG_STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'IN_PROGRESS', label: 'In Progress' },
  { value: 'COMPLETED', label: 'Completed' },
] as const;

export default function AssetDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const initialAsset = (location.state as { asset?: Asset } | null)?.asset ?? null;

  const [asset, setAsset] = useState<Asset | null>(initialAsset);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');

  // Form state for new log
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [submitting, setSubmitting] = useState(false);

  const canWriteLogs =
    user?.orgRole === 'ADMIN' ||
    user?.orgRole === 'FACILITY_MANAGER' ||
    user?.orgRole === 'TECHNICIAN';
  const canDeleteLogs =
    user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';

  useEffect(() => {
    if (!id) {
      navigate('/dashboard');
      return;
    }

    let cancelled = false;

    const fetchAssetAndLogs = async () => {
      try {
        setLoadError('');
        const [assetResponse, logsResponse] = await Promise.all([
          api.get(`/assets/${id}`),
          api.get(`/maintenance/${id}`),
        ]);
        if (!cancelled) {
          setAsset(assetResponse.data);
          setLogs(logsResponse.data);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setLoadError(err.response?.data?.message || 'Failed to load asset details and logs.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchAssetAndLogs();

    return () => {
      cancelled = true;
    };
  }, [id, logout, navigate]);

  const handleAddLog = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setFormError('Title is required.');
      return;
    }

    setSubmitting(true);
    setFormError('');

    try {
      const response = await api.post(`/maintenance/${id}`, {
        title: trimmedTitle,
        notes: notes.trim() || null,
        status,
      });
      setLogs((prev) => [response.data, ...prev]);
      setTitle('');
      setNotes('');
      setStatus('OPEN');
    } catch (err: any) {
      setFormError(err.response?.data?.message || 'Failed to add maintenance log.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (logId: string, newStatus: string) => {
    try {
      const response = await api.patch(`/maintenance/${logId}`, { status: newStatus });
      setLogs((prev) => prev.map((log) => (log.id === logId ? response.data : log)));
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to update log status.');
    }
  };

  const handleDeleteLog = async (logId: string) => {
    if (!window.confirm('Delete this maintenance log?')) return;
    try {
      await api.delete(`/maintenance/${logId}`);
      setLogs((prev) => prev.filter((log) => log.id !== logId));
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete log.');
    }
  };

  const getLogStatusStyle = (logStatus: string) => {
    if (logStatus === 'COMPLETED') {
      return { backgroundColor: '#d4edda', color: '#155724' };
    }
    if (logStatus === 'IN_PROGRESS') {
      return { backgroundColor: '#cce5ff', color: '#004085' };
    }
    return { backgroundColor: '#fff3cd', color: '#856404' };
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '900px', margin: '0 auto' }}>
      <button
        onClick={() => navigate('/dashboard')}
        style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', marginBottom: '20px' }}
      >
        ← Back to Dashboard
      </button>

      {loadError && <p style={{ color: 'red', marginBottom: '20px' }}>{loadError}</p>}

      {asset && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px', backgroundColor: '#f8f9fa' }}>
          <h2 style={{ margin: '0 0 8px 0', color: '#333' }}>{asset.name}</h2>
          <p style={{ margin: '0 0 5px 0', color: '#555' }}>
            <strong>Serial Number:</strong> {asset.serialNumber || 'N/A'}
          </p>
          {asset.category && (
            <p style={{ margin: '0 0 5px 0', color: '#555' }}>
              <strong>Category:</strong> {asset.category}
            </p>
          )}
          <p style={{ margin: '0', color: '#555' }}>
            <strong>Status:</strong> {asset.status}
          </p>
        </div>
      )}

      {/* Only ADMIN, FACILITY_MANAGER, and TECHNICIAN can log maintenance */}
      {asset && !loadError && canWriteLogs && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginTop: 0 }}>Log Maintenance / Inspection</h3>
          {formError && <p style={{ color: 'red' }}>{formError}</p>}

          <form onSubmit={handleAddLog} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>Title</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                placeholder="e.g., Replaced hydraulic seal"
                style={{ width: '100%', padding: '10px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>Technician Notes</label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={3}
                placeholder="Optional details about parts used or next inspection..."
                style={{ width: '100%', padding: '10px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px' }}>Log Status</label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                style={{ width: '100%', padding: '10px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              >
                {LOG_STATUS_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '10px 16px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', alignSelf: 'flex-start' }}
            >
              {submitting ? 'Saving...' : '+ Add Log'}
            </button>
          </form>
        </div>
      )}

      {/* Maintenance History List */}
      {asset && !loadError && (
        <>
          <h3>Maintenance History</h3>
          {loading ? (
            <p>Loading logs...</p>
          ) : logs.length === 0 ? (
            <p style={{ color: '#666' }}>No maintenance logs recorded for this asset yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {logs.map((log) => (
                <div key={log.id} style={{ border: '1px solid #ddd', padding: '16px', borderRadius: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', gap: '10px' }}>
                    <strong style={{ fontSize: '16px', color: '#333' }}>{log.title}</strong>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      {canWriteLogs ? (
                        <select
                          value={log.status}
                          onChange={(e) => handleStatusChange(log.id, e.target.value)}
                          style={{
                            padding: '4px 8px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            border: '1px solid #ccc',
                            ...getLogStatusStyle(log.status),
                          }}
                        >
                          {LOG_STATUS_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span
                          style={{
                            padding: '4px 8px',
                            borderRadius: '4px',
                            fontSize: '12px',
                            fontWeight: 'bold',
                            ...getLogStatusStyle(log.status),
                          }}
                        >
                          {log.status}
                        </span>
                      )}

                      {canDeleteLogs && (
                        <button
                          onClick={() => handleDeleteLog(log.id)}
                          style={{ padding: '4px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                  {log.notes && <p style={{ margin: '0 0 8px 0', color: '#555', fontSize: '14px' }}>{log.notes}</p>}
                  <small style={{ color: '#888' }}>
                    Logged on {new Date(log.performedAt).toLocaleString()}
                  </small>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}