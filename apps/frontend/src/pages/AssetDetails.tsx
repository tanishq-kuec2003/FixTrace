import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Asset } from '../types/asset';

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

function formatDate(isoDate?: string | null): string {
  if (!isoDate) return 'N/A';
  return new Date(isoDate).toLocaleDateString();
}

export default function AssetDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, logout } = useAuth();
  const qrContainerRef = useRef<HTMLDivElement>(null);

  const initialAsset = (location.state as { asset?: Asset } | null)?.asset ?? null;

  const [asset, setAsset] = useState<Asset | null>(initialAsset);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedQr, setCopiedQr] = useState(false);

  // Form state for new log
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [submitting, setSubmitting] = useState(false);

  const canManageAssets =
    user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';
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
          api.get<Asset>(`/assets/${id}`),
          api.get<MaintenanceLog[]>(`/maintenance/${id}`),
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

  const qrUrl = asset ? `${window.location.origin}/qr/${asset.qrCodeId}` : '';

  const handleCopyQrLink = async () => {
    if (!qrUrl) return;
    try {
      await navigator.clipboard.writeText(qrUrl);
      setCopiedQr(true);
      setTimeout(() => setCopiedQr(false), 2000);
    } catch {
      alert(`QR Link: ${qrUrl}`);
    }
  };

  const handleDownloadQrSvg = () => {
    if (!asset || !qrContainerRef.current) return;
    const svgElement = qrContainerRef.current.querySelector('svg');
    if (!svgElement) return;

    const serializer = new XMLSerializer();
    const svgSource = serializer.serializeToString(svgElement);
    const blob = new Blob([svgSource], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fixtrace-qr-${asset.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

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
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1000px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ← Back to Dashboard
        </button>

        {asset && canManageAssets && (
          <button
            onClick={() => navigate(`/edit-asset/${asset.id}`)}
            style={{ padding: '8px 16px', backgroundColor: '#ffc107', color: '#333', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            Edit Equipment
          </button>
        )}
      </div>

      {loadError && <p style={{ color: 'red', marginBottom: '20px' }}>{loadError}</p>}

      {asset && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 230px', gap: '20px', marginBottom: '30px' }}>
          {/* Asset Specifications Card */}
          <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', backgroundColor: '#f8f9fa' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
              <h2 style={{ margin: 0, color: '#333' }}>{asset.name}</h2>
              <span style={{ padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold', backgroundColor: '#e9ecef', color: '#333' }}>
                {asset.status}
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px 16px', fontSize: '14px', color: '#555' }}>
              <div><strong>Category:</strong> {asset.category}</div>
              <div><strong>Serial Number:</strong> {asset.serialNumber || 'N/A'}</div>
              <div><strong>Manufacturer:</strong> {asset.manufacturer || 'N/A'}</div>
              <div><strong>Model Number:</strong> {asset.modelNumber || 'N/A'}</div>
              <div><strong>Location:</strong> {asset.location?.name || 'Unassigned'}</div>
              <div><strong>Department:</strong> {asset.department?.name || 'Unassigned'}</div>
              <div><strong>Purchase Date:</strong> {formatDate(asset.purchaseDate)}</div>
              <div><strong>Warranty Expiry:</strong> {formatDate(asset.warrantyExpiry)}</div>
            </div>
          </div>

          {/* QR Code Label Card */}
          <div style={{ border: '1px solid #ddd', padding: '16px', borderRadius: '8px', backgroundColor: '#fff', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '10px' }}>
            <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#555' }}>Asset QR Label</div>
            <div ref={qrContainerRef} style={{ padding: '8px', backgroundColor: '#fff', border: '1px solid #eee', borderRadius: '4px' }}>
              <QRCodeSVG value={qrUrl} size={132} level="M" />
            </div>
            <div style={{ display: 'flex', gap: '6px', width: '100%' }}>
              <button
                type="button"
                onClick={handleCopyQrLink}
                style={{ flex: 1, padding: '6px 8px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
              >
                {copiedQr ? 'Copied!' : 'Copy Link'}
              </button>
              <button
                type="button"
                onClick={handleDownloadQrSvg}
                style={{ flex: 1, padding: '6px 8px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
              >
                Download SVG
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Asset Lifecycle History Timeline */}
      {asset && !loadError && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginTop: 0 }}>Asset Lifecycle History</h3>
          {!asset.history || asset.history.length === 0 ? (
            <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
              No lifecycle events recorded yet. Status changes and relocations will appear here automatically.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {asset.history.map((event) => (
                <div
                  key={event.id}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', padding: '10px 12px', backgroundColor: '#f8f9fa', borderRadius: '6px', fontSize: '13px' }}
                >
                  <div>
                    <span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '4px', backgroundColor: '#dee2e6', fontWeight: 'bold', fontSize: '11px', marginRight: '8px' }}>
                      {event.eventType}
                    </span>
                    <span style={{ color: '#333' }}>{event.description}</span>
                  </div>
                  <small style={{ color: '#777', whiteSpace: 'nowrap' }}>
                    {new Date(event.timestamp).toLocaleString()}
                  </small>
                </div>
              ))}
            </div>
          )}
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