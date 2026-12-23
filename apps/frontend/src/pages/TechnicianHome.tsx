import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { Asset } from '../types/asset';
import {
  getPriorityStyle,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrder } from '../types/workOrder';

export default function TechnicianHome() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [myOrders, setMyOrders] = useState<WorkOrder[]>([]);
  const [assets, setAssets] = useState<Asset[]>([]);
  const [assetSearch, setAssetSearch] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [conflictBanner, setConflictBanner] = useState('');

  // Inline decline state
  const [decliningId, setDecliningId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [respondingId, setRespondingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setError('');
      setConflictBanner('');
      const [ordersRes, assetsRes] = await Promise.all([
        api.get<WorkOrder[]>('/work-orders', { params: { assignedTechnicianId: 'ME' } }),
        api.get<Asset[]>('/assets'),
      ]);
      setMyOrders(ordersRes.data);
      setAssets(assetsRes.data);
    } catch (err: any) {
      if (err.response?.status === 401) {
        logout();
        navigate('/login');
      } else {
        setError(err.response?.data?.message || 'Failed to load your work queue.');
      }
    } finally {
      setLoading(false);
    }
  }, [logout, navigate]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleRespond = async (
    wo: WorkOrder,
    action: 'ACCEPT' | 'REJECT',
    notes?: string
  ) => {
    if (action === 'REJECT' && !notes?.trim()) {
      setError('Please enter a reason before declining an assignment.');
      return;
    }

    setError('');
    setConflictBanner('');
    setRespondingId(wo.id);

    try {
      const res = await api.patch<WorkOrder>(`/work-orders/${wo.id}/respond`, {
        action,
        version: wo.version,
        notes: notes?.trim() || null,
      });

      if (action === 'ACCEPT') {
        setMyOrders((prev) =>
          prev.map((item) => (item.id === wo.id ? res.data : item))
        );
      } else {
        // Declined ticket returns to manager queue unassigned
        setMyOrders((prev) => prev.filter((item) => item.id !== wo.id));
        setDecliningId(null);
        setDeclineReason('');
      }
    } catch (err: any) {
      if (err.response?.status === 409) {
        setConflictBanner(
          err.response?.data?.message ||
            'This work order was updated by someone else. Refresh your queue.'
        );
      } else {
        setError(err.response?.data?.message || 'Failed to submit response.');
      }
    } finally {
      setRespondingId(null);
    }
  };

  const pendingAcceptance = myOrders.filter((w) => w.status === 'ASSIGNED');
  const activeWork = myOrders.filter(
    (w) => w.status === 'IN_PROGRESS' || w.status === 'ON_HOLD'
  );
  const completedWork = myOrders.filter((w) =>
    ['RESOLVED', 'VERIFIED', 'CLOSED'].includes(w.status)
  );

  const filteredAssets = assets.filter((asset) => {
    const q = assetSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      asset.name.toLowerCase().includes(q) ||
      asset.category.toLowerCase().includes(q) ||
      (asset.serialNumber?.toLowerCase().includes(q) ?? false) ||
      (asset.location?.name.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <div style={{ padding: '36px 24px', fontFamily: 'sans-serif', maxWidth: '1150px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '22px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Technician Work Queue</h2>
          <div style={{ fontSize: '13px', color: '#555' }}>
            {user?.organizationName} • Signed in as{' '}
            <strong>{user?.firstName} {user?.lastName}</strong>{' '}
            <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#cce5ff', color: '#004085', fontSize: '11px', fontWeight: 'bold' }}>
              TECHNICIAN
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate('/work-orders')}
            style={{ padding: '8px 14px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            All Work Orders
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '8px 14px', backgroundColor: '#495057', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Assets Overview
          </button>
          <button
            onClick={() => navigate('/work-orders/new')}
            style={{ padding: '8px 14px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            + Report Fault
          </button>
          <button
            onClick={() => navigate('/profile')}
            style={{ padding: '8px 14px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Profile
          </button>
          <button
            onClick={() => {
              logout();
              navigate('/login');
            }}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Logout
          </button>
        </div>
      </div>

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #b6d4fe', backgroundColor: '#cce5ff' }}>
          <div style={{ fontSize: '12px', color: '#004085' }}>Awaiting Accept / Decline</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#004085' }}>{pendingAcceptance.length}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
          <div style={{ fontSize: '12px', color: '#856404' }}>Active Jobs</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#856404' }}>{activeWork.length}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #c3e6cb', backgroundColor: '#d4edda' }}>
          <div style={{ fontSize: '12px', color: '#155724' }}>Resolved / Verified</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#155724' }}>{completedWork.length}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>Floor Equipment</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#333' }}>{assets.length}</div>
        </div>
      </div>

      {conflictBanner && (
        <div style={{ backgroundColor: '#fff3cd', border: '1px solid #ffeeba', color: '#856404', padding: '12px 16px', borderRadius: '6px', marginBottom: '18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
          <span>{conflictBanner}</span>
          <button
            onClick={loadData}
            style={{ padding: '6px 12px', backgroundColor: '#856404', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Refresh Queue
          </button>
        </div>
      )}

      {error && <p style={{ color: '#dc3545', marginBottom: '16px' }}>{error}</p>}

      {loading ? (
        <p>Loading your work queue...</p>
      ) : (
        <>
          {/* Section 1: Pending Acceptance */}
          <div style={{ marginBottom: '28px' }}>
            <h3 style={{ marginTop: 0 }}>New Assignments — Accept or Decline ({pendingAcceptance.length})</h3>
            {pendingAcceptance.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px' }}>No pending assignments waiting for your response.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {pendingAcceptance.map((wo) => (
                  <div
                    key={wo.id}
                    style={{ border: '2px solid #0d6efd', borderRadius: '8px', padding: '16px 20px', backgroundColor: '#f8fbff' }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '6px' }}>
                      <div>
                        <strong
                          onClick={() => navigate(`/work-orders/${wo.id}`)}
                          style={{ fontSize: '16px', color: '#0056b3', cursor: 'pointer', textDecoration: 'underline' }}
                        >
                          {wo.title}
                        </strong>
                        <span style={{ fontSize: '12px', color: '#777', marginLeft: '8px' }}>v{wo.version}</span>
                      </div>
                      <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                        {wo.priority}
                      </span>
                    </div>

                    <div style={{ fontSize: '13px', color: '#555', marginBottom: '12px' }}>
                      <strong>Asset:</strong> {wo.asset.name}
                      {wo.asset.location ? ` (${wo.asset.location.name})` : ''}
                      {wo.expectedCompletionAt && (
                        <>
                          {' • '}
                          <strong>Due:</strong> {new Date(wo.expectedCompletionAt).toLocaleDateString()}
                        </>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <button
                        disabled={respondingId === wo.id}
                        onClick={() => handleRespond(wo, 'ACCEPT')}
                        style={{ padding: '7px 14px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}
                      >
                        {respondingId === wo.id ? 'Processing...' : 'Accept Job'}
                      </button>

                      <button
                        disabled={respondingId === wo.id}
                        onClick={() => {
                          setDecliningId(decliningId === wo.id ? null : wo.id);
                          setDeclineReason('');
                        }}
                        style={{ padding: '7px 14px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}
                      >
                        {decliningId === wo.id ? 'Cancel Decline' : 'Decline'}
                      </button>

                      <button
                        onClick={() => navigate(`/work-orders/${wo.id}`)}
                        style={{ padding: '7px 14px', backgroundColor: '#fff', color: '#333', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}
                      >
                        View Details
                      </button>
                    </div>

                    {decliningId === wo.id && (
                      <div style={{ marginTop: '12px', display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <input
                          type="text"
                          value={declineReason}
                          onChange={(e) => setDeclineReason(e.target.value)}
                          placeholder="Reason for declining (e.g., overloaded, missing electrical certification)..."
                          style={{ flex: '1 1 260px', padding: '8px 10px', border: '1px solid #ccc', borderRadius: '4px' }}
                        />
                        <button
                          disabled={respondingId === wo.id || !declineReason.trim()}
                          onClick={() => handleRespond(wo, 'REJECT', declineReason)}
                          style={{ padding: '8px 14px', backgroundColor: '#b02a37', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}
                        >
                          Confirm Decline
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 2: Active Jobs */}
          <div style={{ marginBottom: '28px' }}>
            <h3>Active Jobs ({activeWork.length})</h3>
            {activeWork.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px' }}>No active repairs in progress.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {activeWork.map((wo) => (
                  <div
                    key={wo.id}
                    onClick={() => navigate(`/work-orders/${wo.id}`)}
                    style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '14px 18px', cursor: 'pointer', backgroundColor: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}
                  >
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '15px', color: '#222' }}>{wo.title}</div>
                      <div style={{ fontSize: '12px', color: '#666' }}>
                        {wo.asset.name}
                        {wo.asset.location ? ` (${wo.asset.location.name})` : ''}
                        {wo.expectedCompletionAt && ` • Due ${new Date(wo.expectedCompletionAt).toLocaleDateString()}`}
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                        {wo.priority}
                      </span>
                      <span style={{ padding: '3px 10px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                        {wo.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 3: Floor Equipment Field Updates */}
          <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px', marginBottom: '28px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 2px 0' }}>Update Equipment Status & Inspections</h3>
                <div style={{ fontSize: '12px', color: '#666' }}>
                  Select any equipment to change operational status, relocate, or log an inspection note.
                </div>
              </div>
              <input
                type="text"
                value={assetSearch}
                onChange={(e) => setAssetSearch(e.target.value)}
                placeholder="Search equipment, serial, or location..."
                style={{ width: '260px', padding: '8px 10px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' }}
              />
            </div>

            {filteredAssets.length === 0 ? (
              <p style={{ color: '#666', fontSize: '13px', marginBottom: 0 }}>No matching equipment.</p>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '10px' }}>
                {filteredAssets.slice(0, 8).map((asset) => (
                  <div
                    key={asset.id}
                    onClick={() => navigate(`/assets/${asset.id}`)}
                    style={{ border: '1px solid #eee', borderRadius: '6px', padding: '12px', backgroundColor: '#f8f9fa', cursor: 'pointer' }}
                  >
                    <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#222' }}>{asset.name}</div>
                    <div style={{ fontSize: '12px', color: '#666' }}>
                      {asset.status} • {asset.location?.name || 'Unassigned'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Section 4: Completed History */}
          <div>
            <h3>Completed / Resolved ({completedWork.length})</h3>
            {completedWork.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px' }}>No completed repairs yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {completedWork.slice(0, 10).map((wo) => (
                  <div
                    key={wo.id}
                    onClick={() => navigate(`/work-orders/${wo.id}`)}
                    style={{ border: '1px solid #eee', borderRadius: '6px', padding: '12px 16px', cursor: 'pointer', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px' }}
                  >
                    <div>
                      <span style={{ fontWeight: 'bold', fontSize: '14px', color: '#333' }}>{wo.title}</span>
                      <span style={{ fontSize: '12px', color: '#777', marginLeft: '8px' }}>{wo.asset.name}</span>
                    </div>
                    <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                      {wo.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}