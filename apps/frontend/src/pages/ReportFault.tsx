import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Asset } from '../types/asset';
import { WORK_ORDER_PRIORITIES } from '../types/workOrder';
import type { WorkOrderPriority } from '../types/workOrder';

export default function ReportFault() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { logout } = useAuth();

  const preselectedAssetId = searchParams.get('assetId') || '';

  const [assets, setAssets] = useState<Asset[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(true);

  const [assetId, setAssetId] = useState(preselectedAssetId);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<WorkOrderPriority>('MEDIUM');
  const [faultCategory, setFaultCategory] = useState('');
  const [expectedCompletionAt, setExpectedCompletionAt] = useState('');
  const [evidenceText, setEvidenceText] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    const fetchAssets = async () => {
      try {
        const res = await api.get<Asset[]>('/assets');
        if (!cancelled) {
          // Backend blocks reporting faults on RETIRED assets
          const activeAssets = res.data.filter((a) => a.status !== 'RETIRED');
          setAssets(activeAssets);

          if (preselectedAssetId && activeAssets.some((a) => a.id === preselectedAssetId)) {
            setAssetId(preselectedAssetId);
          } else if (!preselectedAssetId && activeAssets.length === 1) {
            setAssetId(activeAssets[0].id);
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError('Failed to load equipment list.');
        }
      } finally {
        if (!cancelled) setLoadingAssets(false);
      }
    };

    fetchAssets();

    return () => {
      cancelled = true;
    };
  }, [preselectedAssetId, logout, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!assetId) {
      setError('Please select an asset.');
      return;
    }

    const evidenceUrls = evidenceText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    setSubmitting(true);

    try {
      const res = await api.post('/work-orders', {
        assetId,
        title: title.trim(),
        description: description.trim(),
        priority,
        faultCategory: faultCategory.trim() || null,
        expectedCompletionAt: expectedCompletionAt || null,
        evidenceUrls,
      });

      navigate(`/work-orders/${res.data.id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to submit fault report.');
      setSubmitting(false);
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
    <div style={{ maxWidth: '640px', margin: '40px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '8px', fontFamily: 'sans-serif' }}>
      <h2 style={{ marginTop: 0 }}>Report Equipment Fault</h2>
      <p style={{ marginTop: 0, fontSize: '14px', color: '#666' }}>
        Create a tracked work order so a Facility Manager can triage and assign a technician.
      </p>

      {error && (
        <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px 14px', borderRadius: '4px', marginBottom: '16px' }}>
          {error}
        </div>
      )}

      {loadingAssets ? (
        <p>Loading active assets...</p>
      ) : assets.length === 0 ? (
        <div>
          <p style={{ color: '#666' }}>No active (non-retired) assets available to report a fault on.</p>
          <button
            onClick={() => navigate('/work-orders')}
            style={{ padding: '10px 16px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Back to Work Orders
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Equipment *</label>
            <select
              value={assetId}
              onChange={(e) => setAssetId(e.target.value)}
              required
              style={inputStyle}
            >
              <option value="">Select equipment...</option>
              {assets.map((asset) => (
                <option key={asset.id} value={asset.id}>
                  {asset.name} ({asset.status})
                  {asset.location ? ` — ${asset.location.name}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Fault Title *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              minLength={3}
              maxLength={150}
              placeholder="e.g., Coolant leak under compressor"
              style={inputStyle}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Description *</label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              required
              minLength={5}
              rows={4}
              placeholder="Describe symptoms, error codes, unusual noise, or safety impact..."
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Priority</label>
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
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Fault Category</label>
              <input
                type="text"
                value={faultCategory}
                onChange={(e) => setFaultCategory(e.target.value)}
                placeholder="e.g., Electrical, Hydraulic, Mechanical"
                style={inputStyle}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>
              Target Completion Date (optional)
            </label>
            <input
              type="date"
              value={expectedCompletionAt}
              onChange={(e) => setExpectedCompletionAt(e.target.value)}
              style={inputStyle}
            />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>
              Evidence Image / Doc URLs (optional, one per line)
            </label>
            <textarea
              value={evidenceText}
              onChange={(e) => setEvidenceText(e.target.value)}
              rows={2}
              placeholder="https://example.com/photo-1.jpg"
              style={inputStyle}
            />
          </div>

          <div style={{ display: 'flex', gap: '10px', marginTop: '8px' }}>
            <button
              type="button"
              onClick={() => navigate(preselectedAssetId ? `/assets/${preselectedAssetId}` : '/work-orders')}
              style={{ padding: '12px', flex: 1, backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '12px', flex: 1, backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              {submitting ? 'Submitting...' : 'Submit Fault Report'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}