import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import NotificationBell from '../components/NotificationBell';
import {
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
  getPriorityStyle,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrderPriority, WorkOrderStatus } from '../types/workOrder';
import type { AssetStatus } from '../types/asset';
import type { RecurringFailureFlag } from '../types/intelligence';

interface AnalyticsOverview {
  summary: {
    totalWorkOrders: number;
    openCount: number;
    activeCount: number;
    completedCount: number;
    slaBreachedActiveCount: number;
    slaComplianceRate: number;
    mttrHours: number | null;
    totalAssets: number;
    assetHealthRate: number;
  };
  breakdowns: {
    byStatus: Record<WorkOrderStatus, number>;
    byPriority: Record<WorkOrderPriority, number>;
    byAssetStatus: Record<AssetStatus, number>;
  };
  technicianWorkload: Array<{
    userId: string;
    name: string;
    role: string;
    activeJobs: number;
    completedJobs: number;
    breachedActiveJobs: number;
  }>;
  atRiskWorkOrders: Array<{
    id: string;
    title: string;
    status: WorkOrderStatus;
    priority: WorkOrderPriority;
    assetName: string;
    locationName: string | null;
    assignedTechnicianName: string;
    slaDueAt: string | null;
    slaBreachedAt: string | null;
    isOverdue: boolean;
  }>;
}

export default function Analytics() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [data, setData] = useState<AnalyticsOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [recurringDays, setRecurringDays] = useState(30);
  const [recurringThreshold, setRecurringThreshold] = useState(3);
  const [recurringItems, setRecurringItems] = useState<RecurringFailureFlag[]>([]);
  const [loadingRecurring, setLoadingRecurring] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const loadAnalytics = async () => {
      try {
        setError('');
        const res = await api.get<AnalyticsOverview>('/analytics/overview');
        if (!cancelled) setData(res.data);
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError(err.response?.data?.message || 'Failed to load operational analytics.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadAnalytics();

    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  useEffect(() => {
    let cancelled = false;
    setLoadingRecurring(true);

    api
      .get<{ items: RecurringFailureFlag[] }>('/intelligence/recurring-failures', {
        params: { days: recurringDays, threshold: recurringThreshold },
      })
      .then((res) => {
        if (!cancelled) setRecurringItems(res.data.items);
      })
      .catch(() => {
        if (!cancelled) setRecurringItems([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingRecurring(false);
      });

    return () => {
      cancelled = true;
    };
  }, [recurringDays, recurringThreshold]);

  const totalWOs = data?.summary.totalWorkOrders || 0;

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Operational Analytics & SLA Health</h2>
          <div style={{ fontSize: '13px', color: '#666' }}>{user?.organizationName}</div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <NotificationBell />
          <button
            onClick={() => navigate('/audit-logs')}
            style={{ padding: '8px 14px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Audit Logs
          </button>
          <button
            onClick={() => navigate('/work-orders')}
            style={{ padding: '8px 14px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Work Orders
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            ← Dashboard
          </button>
        </div>
      </div>

      {error && <p style={{ color: '#dc3545' }}>{error}</p>}

      {loading || !data ? (
        <p>Loading operational metrics...</p>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '14px', marginBottom: '28px' }}>
            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #c3e6cb', backgroundColor: '#d4edda' }}>
              <div style={{ fontSize: '12px', color: '#155724' }}>SLA Compliance Rate</div>
              <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#155724' }}>
                {data.summary.slaComplianceRate}%
              </div>
            </div>

            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #b6d4fe', backgroundColor: '#e7f1ff' }}>
              <div style={{ fontSize: '12px', color: '#084298' }}>Mean Time to Repair (MTTR)</div>
              <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#084298' }}>
                {data.summary.mttrHours !== null ? `${data.summary.mttrHours}h` : 'N/A'}
              </div>
            </div>

            <div
              style={{
                padding: '16px',
                borderRadius: '8px',
                border: data.summary.slaBreachedActiveCount > 0 ? '1px solid #dc3545' : '1px solid #ddd',
                backgroundColor: data.summary.slaBreachedActiveCount > 0 ? '#f8d7da' : '#f8f9fa',
              }}
            >
              <div style={{ fontSize: '12px', color: data.summary.slaBreachedActiveCount > 0 ? '#721c24' : '#666' }}>
                Active SLA Breaches
              </div>
              <div style={{ fontSize: '28px', fontWeight: 'bold', color: data.summary.slaBreachedActiveCount > 0 ? '#721c24' : '#333' }}>
                {data.summary.slaBreachedActiveCount}
              </div>
            </div>

            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
              <div style={{ fontSize: '12px', color: '#856404' }}>Active Work Orders</div>
              <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#856404' }}>
                {data.summary.activeCount}
              </div>
            </div>

            <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
              <div style={{ fontSize: '12px', color: '#666' }}>Asset Uptime Health</div>
              <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#333' }}>
                {data.summary.assetHealthRate}%
              </div>
            </div>
          </div>

          <div
            style={{
              border: recurringItems.length > 0 ? '1px solid #dc3545' : '1px solid #ddd',
              backgroundColor: recurringItems.length > 0 ? '#fff5f5' : '#fff',
              borderRadius: '8px',
              padding: '20px',
              marginBottom: '28px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
              <div>
                <h3 style={{ margin: '0 0 2px 0', color: recurringItems.length > 0 ? '#721c24' : '#222' }}>
                  Recurring Failure Alerts ({recurringItems.length})
                </h3>
                <div style={{ fontSize: '12px', color: '#666' }}>
                  Flags equipment experiencing repeat breakdowns within a rolling window.
                </div>
              </div>

              <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap', fontSize: '13px' }}>
                <select
                  value={recurringDays}
                  onChange={(e) => setRecurringDays(Number(e.target.value))}
                  style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: '4px' }}
                >
                  <option value={30}>Last 30 days</option>
                  <option value={60}>Last 60 days</option>
                  <option value={90}>Last 90 days</option>
                </select>
                <select
                  value={recurringThreshold}
                  onChange={(e) => setRecurringThreshold(Number(e.target.value))}
                  style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: '4px' }}
                >
                  <option value={2}>2+ faults</option>
                  <option value={3}>3+ faults</option>
                  <option value={5}>5+ faults</option>
                </select>
              </div>
            </div>

            {loadingRecurring ? (
              <p style={{ fontSize: '13px', color: '#666', marginBottom: 0 }}>Scanning failure history...</p>
            ) : recurringItems.length === 0 ? (
              <p style={{ fontSize: '13px', color: '#155724', marginBottom: 0 }}>
                No equipment met the {recurringThreshold}+ faults threshold in the last {recurringDays} days.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {recurringItems.map((flag) => (
                  <div
                    key={flag.assetId}
                    style={{
                      backgroundColor: '#fff',
                      border: flag.severity === 'CRITICAL' ? '1px solid #dc3545' : '1px solid #fd7e14',
                      borderRadius: '6px',
                      padding: '12px 16px',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            padding: '2px 7px',
                            borderRadius: '4px',
                            fontSize: '11px',
                            fontWeight: 'bold',
                            backgroundColor: flag.severity === 'CRITICAL' ? '#dc3545' : '#fd7e14',
                            color: '#fff',
                          }}
                        >
                          {flag.severity}
                        </span>
                        <strong style={{ fontSize: '14px', color: '#222' }}>{flag.assetName}</strong>
                        <span style={{ fontSize: '12px', color: '#721c24', fontWeight: 'bold' }}>
                          {flag.faultCount} faults / {flag.windowDays}d
                        </span>
                      </div>
                      <div style={{ fontSize: '12px', color: '#555' }}>
                        {flag.locationName || 'Unassigned'} • Top faults:{' '}
                        {flag.topFaultCategories
                          .slice(0, 2)
                          .map((c) => `${c.category} (${c.count})`)
                          .join(', ')}{' '}
                        • Suggested check: every {flag.suggestedIntervalDays}d
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px' }}>
                      <button
                        onClick={() => navigate(`/assets/${flag.assetId}/passport`)}
                        style={{ padding: '6px 12px', backgroundColor: '#6610f2', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                      >
                        Open Passport
                      </button>
                      <button
                        onClick={() => navigate(`/assets/${flag.assetId}`)}
                        style={{ padding: '6px 12px', backgroundColor: '#e9ecef', color: '#333', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Asset Details
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '28px' }}>
            <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
              <h3 style={{ marginTop: 0 }}>Work Orders by Priority</h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {WORK_ORDER_PRIORITIES.map((priority) => {
                  const count = data.breakdowns.byPriority[priority] || 0;
                  const pct = totalWOs > 0 ? Math.round((count / totalWOs) * 100) : 0;
                  const pStyle = getPriorityStyle(priority);
                  return (
                    <div key={priority}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '13px', marginBottom: '4px' }}>
                        <strong>{priority}</strong>
                        <span>{count} ({pct}%)</span>
                      </div>
                      <div style={{ height: '8px', backgroundColor: '#e9ecef', borderRadius: '4px', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            backgroundColor: pStyle.backgroundColor,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
              <h3 style={{ marginTop: 0 }}>Work Orders by Status</h3>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                {WORK_ORDER_STATUSES.map((status) => (
                  <div
                    key={status}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid #eee',
                      fontSize: '12px',
                    }}
                  >
                    <span
                      style={{
                        padding: '2px 6px',
                        borderRadius: '4px',
                        fontWeight: 'bold',
                        ...getWorkOrderStatusStyle(status),
                      }}
                    >
                      {status}
                    </span>
                    <strong>{data.breakdowns.byStatus[status] || 0}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px', marginBottom: '28px' }}>
            <h3 style={{ marginTop: 0 }}>At-Risk & Overdue Active Work Orders</h3>
            {data.atRiskWorkOrders.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
                No active SLA-tracked work orders right now.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {data.atRiskWorkOrders.map((wo) => (
                  <div
                    key={wo.id}
                    onClick={() => navigate(`/work-orders/${wo.id}`)}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      flexWrap: 'wrap',
                      gap: '10px',
                      padding: '12px 14px',
                      borderRadius: '6px',
                      border: wo.isOverdue ? '1px solid #dc3545' : '1px solid #eee',
                      backgroundColor: wo.isOverdue ? '#fff5f5' : '#f8f9fa',
                      cursor: 'pointer',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#222' }}>
                        {wo.title}
                      </div>
                      <div style={{ fontSize: '12px', color: '#555' }}>
                        {wo.assetName}
                        {wo.locationName ? ` (${wo.locationName})` : ''} • Assigned:{' '}
                        {wo.assignedTechnicianName}
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                      <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                        {wo.priority}
                      </span>
                      <span style={{ padding: '3px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                        {wo.status}
                      </span>
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 'bold',
                          backgroundColor: wo.isOverdue ? '#dc3545' : '#e9ecef',
                          color: wo.isOverdue ? '#fff' : '#333',
                        }}
                      >
                        {wo.isOverdue
                          ? 'SLA BREACHED'
                          : wo.slaDueAt
                          ? `Due ${new Date(wo.slaDueAt).toLocaleString()}`
                          : 'Tracked'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
            <h3 style={{ marginTop: 0 }}>Technician Workload</h3>
            {data.technicianWorkload.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
                No technicians or assigned staff yet.
              </p>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '14px' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid #dee2e6', textAlign: 'left', color: '#555' }}>
                      <th style={{ padding: '10px 8px' }}>Staff Member</th>
                      <th style={{ padding: '10px 8px' }}>Role</th>
                      <th style={{ padding: '10px 8px' }}>Active Jobs</th>
                      <th style={{ padding: '10px 8px' }}>Overdue Active</th>
                      <th style={{ padding: '10px 8px' }}>Completed Repairs</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.technicianWorkload.map((row) => (
                      <tr key={row.userId} style={{ borderBottom: '1px solid #eee' }}>
                        <td style={{ padding: '10px 8px', fontWeight: 'bold' }}>{row.name}</td>
                        <td style={{ padding: '10px 8px', color: '#666', fontSize: '12px' }}>{row.role}</td>
                        <td style={{ padding: '10px 8px' }}>{row.activeJobs}</td>
                        <td
                          style={{
                            padding: '10px 8px',
                            fontWeight: row.breachedActiveJobs > 0 ? 'bold' : 'normal',
                            color: row.breachedActiveJobs > 0 ? '#dc3545' : '#333',
                          }}
                        >
                          {row.breachedActiveJobs}
                        </td>
                        <td style={{ padding: '10px 8px', color: '#155724', fontWeight: 'bold' }}>
                          {row.completedJobs}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}