import { useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useLocation, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Asset, AssetStatus, InfrastructureItem } from '../types/asset';
import {
  formatUserName,
  getPriorityStyle,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrder } from '../types/workOrder';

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
  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [logs, setLogs] = useState<MaintenanceLog[]>([]);
  const [locations, setLocations] = useState<InfrastructureItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [formError, setFormError] = useState('');
  const [copiedQr, setCopiedQr] = useState(false);

  // Worker field update state
  const [fieldStatus, setFieldStatus] = useState<AssetStatus>(
    initialAsset?.status ?? 'OPERATIONAL'
  );
  const [fieldLocationId, setFieldLocationId] = useState(initialAsset?.locationId || '');
  const [inspectionNote, setInspectionNote] = useState('');
  const [savingField, setSavingField] = useState(false);
  const [fieldMessage, setFieldMessage] = useState('');
  const [fieldError, setFieldError] = useState('');

  // Form state for legacy log
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('OPEN');
  const [submitting, setSubmitting] = useState(false);

  const isTechnician = user?.orgRole === 'TECHNICIAN';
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

    const fetchAssetData = async () => {
      try {
        setLoadError('');
        const [assetResponse, workOrdersResponse, logsResponse, locResponse] =
          await Promise.all([
            api.get<Asset>(`/assets/${id}`),
            api.get<WorkOrder[]>('/work-orders', { params: { assetId: id } }),
            api.get<MaintenanceLog[]>(`/maintenance/${id}`),
            api.get<InfrastructureItem[]>('/locations'),
          ]);

        if (!cancelled) {
          setAsset(assetResponse.data);
          setFieldStatus(assetResponse.data.status);
          setFieldLocationId(assetResponse.data.locationId || '');
          setWorkOrders(workOrdersResponse.data);
          setLogs(logsResponse.data);
          setLocations(locResponse.data);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setLoadError(err.response?.data?.message || 'Failed to load asset details.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchAssetData();

    return () => {
      cancelled = true;
    };
  }, [id, logout, navigate]);

  const qrUrl = asset ? `${window.location.origin}/report/${asset.qrCodeId}` : '';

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

  const handleFieldUpdate = async (e: FormEvent) => {
    e.preventDefault();
    if (!asset) return;

    setFieldError('');
    setFieldMessage('');

    const payload: {
      status?: 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE';
      locationId?: string | null;
      inspectionNote?: string | null;
    } = {};

    if (fieldStatus !== asset.status && fieldStatus !== 'RETIRED') {
      payload.status = fieldStatus;
    }

    const currentLoc = asset.locationId || '';
    if (fieldLocationId !== currentLoc) {
      payload.locationId = fieldLocationId || null;
    }

    if (inspectionNote.trim()) {
      payload.inspectionNote = inspectionNote.trim();
    }

    if (Object.keys(payload).length === 0) {
      setFieldError('Change the status, location, or add an inspection note before saving.');
      return;
    }

    setSavingField(true);
    try {
      const res = await api.patch<Asset>(`/assets/${asset.id}/field-update`, payload);
      setAsset(res.data);
      setFieldStatus(res.data.status);
      setFieldLocationId(res.data.locationId || '');
      setInspectionNote('');
      setFieldMessage('Field update saved and logged in Asset Lifecycle History.');
    } catch (err: any) {
      setFieldError(err.response?.data?.message || 'Failed to save field update.');
    } finally {
      setSavingField(false);
    }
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
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '20px' }}>
        <button
          onClick={() => navigate(isTechnician ? '/worker' : '/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          {isTechnician ? '← My Work Queue' : '← Back to Dashboard'}
        </button>

        {asset && (
          <div style={{ display: 'flex', gap: '10px' }}>
            {asset.status !== 'RETIRED' && (
              <button
                onClick={() => navigate(`/work-orders/new?assetId=${asset.id}`)}
                style={{ padding: '8px 16px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                + Report Fault
              </button>
            )}
            {canManageAssets && (
              <button
                onClick={() => navigate(`/edit-asset/${asset.id}`)}
                style={{ padding: '8px 16px', backgroundColor: '#ffc107', color: '#333', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                Edit Equipment
              </button>
            )}
          </div>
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
            <div style={{ fontSize: '11px', color: '#777', textAlign: 'center' }}>
              Opens public fault report (OTP) or staff details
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

      {/* Field Status & Inspection Update Card (Technicians & Managers) */}
      {asset && !loadError && canWriteLogs && (!isTechnician || asset.status !== 'RETIRED') && (
        <div style={{ border: '1px solid #b6d4fe', backgroundColor: '#f8fbff', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginTop: 0 }}>Field Status & Inspection Update</h3>
          {fieldError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{fieldError}</p>}
          {fieldMessage && <p style={{ color: '#155724', fontSize: '13px' }}>{fieldMessage}</p>}

          <form onSubmit={handleFieldUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                  Operational Status
                </label>
                <select
                  value={fieldStatus}
                  onChange={(e) => setFieldStatus(e.target.value as AssetStatus)}
                  style={{ width: '100%', padding: '9px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
                >
                  {asset.status === 'RETIRED' && (
                    <option value="RETIRED" disabled>
                      Retired (select status to reactivate)
                    </option>
                  )}
                  <option value="OPERATIONAL">Operational</option>
                  <option value="DEGRADED">Degraded</option>
                  <option value="DOWN">Down</option>
                  <option value="MAINTENANCE">Maintenance</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                  Current Location
                </label>
                <select
                  value={fieldLocationId}
                  onChange={(e) => setFieldLocationId(e.target.value)}
                  style={{ width: '100%', padding: '9px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
                >
                  <option value="">Unassigned</option>
                  {locations.map((loc) => (
                    <option key={loc.id} value={loc.id}>
                      {loc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                Inspection Note (optional)
              </label>
              <input
                type="text"
                value={inspectionNote}
                onChange={(e) => setInspectionNote(e.target.value)}
                placeholder="e.g., Pressure checked at 4.2 bar; minor dust cleaned"
                style={{ width: '100%', padding: '9px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <button
              type="submit"
              disabled={savingField}
              style={{ padding: '9px 16px', backgroundColor: '#0d6efd', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', alignSelf: 'flex-start' }}
            >
              {savingField ? 'Saving...' : 'Save Field Update'}
            </button>
          </form>
        </div>
      )}

      {/* Asset Work Orders Panel */}
      {asset && !loadError && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
            <h3 style={{ margin: 0 }}>Work Orders ({workOrders.length})</h3>
            <button
              onClick={() => navigate('/work-orders')}
              style={{ padding: '5px 10px', backgroundColor: '#e9ecef', color: '#333', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
            >
              View All Queue →
            </button>
          </div>

          {loading ? (
            <p>Loading work orders...</p>
          ) : workOrders.length === 0 ? (
            <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
              No work orders reported for this asset yet.
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {workOrders.map((wo) => (
                <div
                  key={wo.id}
                  onClick={() => navigate(`/work-orders/${wo.id}`)}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '8px',
                    padding: '12px',
                    border: '1px solid #eee',
                    borderRadius: '6px',
                    backgroundColor: '#f8f9fa',
                    cursor: 'pointer',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#222' }}>
                      {wo.title}
                    </div>
                    <div style={{ fontSize: '12px', color: '#666' }}>
                      Assigned: {formatUserName(wo.assignedTechnician)} • {new Date(wo.createdAt).toLocaleDateString()}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                      {wo.priority}
                    </span>
                    <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                      {wo.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Asset Lifecycle History Timeline */}
      {asset && !loadError && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginTop: 0 }}>Asset Lifecycle History</h3>
          {!asset.history || asset.history.length === 0 ? (
            <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
              No lifecycle events recorded yet. Status changes, repairs, and relocations will appear here automatically.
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

      {/* Legacy quick notes form (kept until MaintenanceLog retirement) */}
      {asset && !loadError && canWriteLogs && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px' }}>
          <h3 style={{ marginTop: 0 }}>Quick Maintenance Note (Legacy)</h3>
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

      {/* Legacy Maintenance History List */}
      {asset && !loadError && (
        <>
          <h3>Maintenance History (Legacy)</h3>
          {loading ? (
            <p>Loading logs...</p>
          ) : logs.length === 0 ? (
            <p style={{ color: '#666' }}>No legacy maintenance logs recorded for this asset yet.</p>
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