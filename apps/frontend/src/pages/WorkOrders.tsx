import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  WORK_ORDER_PRIORITIES,
  WORK_ORDER_STATUSES,
  formatUserName,
  getPriorityStyle,
  getSlaBadgeInfo,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrder, WorkOrderPriority, WorkOrderStatus } from '../types/workOrder';

export default function WorkOrders() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [workOrders, setWorkOrders] = useState<WorkOrder[]>([]);
  const [summaryOrders, setSummaryOrders] = useState<WorkOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | WorkOrderStatus>('ALL');
  const [priorityFilter, setPriorityFilter] = useState<'ALL' | WorkOrderPriority>('ALL');
  const [assigneeFilter, setAssigneeFilter] = useState<'ALL' | 'ME' | 'UNASSIGNED'>('ALL');

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    statusFilter !== 'ALL' ||
    priorityFilter !== 'ALL' ||
    assigneeFilter !== 'ALL';

  useEffect(() => {
    let cancelled = false;

    const fetchQueue = async () => {
      try {
        setLoading(true);
        setError('');

        const params: Record<string, string> = {};
        if (searchQuery.trim()) params.search = searchQuery.trim();
        if (statusFilter !== 'ALL') params.status = statusFilter;
        if (priorityFilter !== 'ALL') params.priority = priorityFilter;
        if (assigneeFilter !== 'ALL') params.assignedTechnicianId = assigneeFilter;

        const res = await api.get<WorkOrder[]>('/work-orders', { params });
        if (!cancelled) {
          setWorkOrders(res.data);
          if (Object.keys(params).length === 0) {
            setSummaryOrders(res.data);
          }
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError(err.response?.data?.message || 'Failed to load work orders.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchQueue();

    return () => {
      cancelled = true;
    };
  }, [searchQuery, statusFilter, priorityFilter, assigneeFilter, logout, navigate]);

  const clearFilters = () => {
    setSearchQuery('');
    setStatusFilter('ALL');
    setPriorityFilter('ALL');
    setAssigneeFilter('ALL');
  };

  const openCount = summaryOrders.filter((w) => w.status === 'OPEN').length;
  const activeRepairCount = summaryOrders.filter((w) =>
    ['UNDER_REVIEW', 'ASSIGNED', 'IN_PROGRESS', 'ON_HOLD'].includes(w.status)
  ).length;
  const pendingVerifyCount = summaryOrders.filter((w) => w.status === 'RESOLVED').length;
  const criticalOpenCount = summaryOrders.filter(
    (w) =>
      w.priority === 'CRITICAL' &&
      !['VERIFIED', 'CLOSED', 'REJECTED'].includes(w.status)
  ).length;

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Work Orders & Fault Queue</h2>
          <div style={{ fontSize: '13px', color: '#666' }}>
            {user?.organizationName} • Role: <strong>{user?.orgRole}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            ← Assets Dashboard
          </button>
          {user?.orgRole === 'TECHNICIAN' && (
            <button
              onClick={() => navigate('/worker')}
              style={{ padding: '8px 14px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              ← My Work Queue
            </button>
          )}
          <button
            onClick={() => navigate('/work-orders/new')}
            style={{ padding: '8px 16px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            + Report Fault
          </button>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '14px', marginBottom: '24px' }}>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
          <div style={{ fontSize: '13px', color: '#666' }}>Total Tickets</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#333' }}>{summaryOrders.length}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #f5c6cb', backgroundColor: '#f8d7da' }}>
          <div style={{ fontSize: '13px', color: '#721c24' }}>Open (Needs Triage)</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#721c24' }}>{openCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
          <div style={{ fontSize: '13px', color: '#856404' }}>Active Repairs</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#856404' }}>{activeRepairCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #bee5eb', backgroundColor: '#d1ecf1' }}>
          <div style={{ fontSize: '13px', color: '#0c5460' }}>Awaiting Verification</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#0c5460' }}>{pendingVerifyCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #dc3545', backgroundColor: '#fff5f5' }}>
          <div style={{ fontSize: '13px', color: '#b02a37' }}>Active Critical</div>
          <div style={{ fontSize: '26px', fontWeight: 'bold', color: '#b02a37' }}>{criticalOpenCount}</div>
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center', marginBottom: '20px' }}>
        <input
          type="text"
          placeholder="Search title, description, fault category, or asset..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ flex: '2 1 260px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        />

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | WorkOrderStatus)}
          style={{ flex: '1 1 150px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        >
          <option value="ALL">All Statuses</option>
          {WORK_ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>

        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value as 'ALL' | WorkOrderPriority)}
          style={{ flex: '1 1 140px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        >
          <option value="ALL">All Priorities</option>
          {WORK_ORDER_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>

        <select
          value={assigneeFilter}
          onChange={(e) => setAssigneeFilter(e.target.value as 'ALL' | 'ME' | 'UNASSIGNED')}
          style={{ flex: '1 1 150px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        >
          <option value="ALL">All Assignees</option>
          <option value="ME">Assigned to Me</option>
          <option value="UNASSIGNED">Unassigned</option>
        </select>

        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            style={{ padding: '10px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}
          >
            Clear
          </button>
        )}
      </div>

      {error && <p style={{ color: '#dc3545' }}>{error}</p>}

      {loading ? (
        <p>Loading work orders...</p>
      ) : workOrders.length === 0 ? (
        <div style={{ padding: '30px', border: '1px dashed #ccc', borderRadius: '8px', textAlign: 'center', color: '#666' }}>
          {hasActiveFilters
            ? 'No work orders match your current filters.'
            : 'No work orders reported yet. Click "+ Report Fault" to create the first one.'}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {workOrders.map((wo) => {
            const slaBadge = getSlaBadgeInfo(wo);

            return (
              <div
                key={wo.id}
                onClick={() => navigate(`/work-orders/${wo.id}`)}
                style={{
                  border: slaBadge?.isBreached ? '1px solid #dc3545' : '1px solid #ddd',
                  borderRadius: '8px',
                  padding: '16px 20px',
                  cursor: 'pointer',
                  backgroundColor: slaBadge?.isBreached ? '#fff9f9' : '#fff',
                  boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '10px', marginBottom: '8px' }}>
                  <div>
                    <strong style={{ fontSize: '16px', color: '#222', marginRight: '10px' }}>
                      {wo.title}
                    </strong>
                    <span style={{ fontSize: '12px', color: '#777' }}>v{wo.version}</span>
                  </div>

                  <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                    {slaBadge && (
                      <span
                        style={{
                          padding: '3px 8px',
                          borderRadius: '4px',
                          fontSize: '11px',
                          fontWeight: 'bold',
                          backgroundColor: slaBadge.backgroundColor,
                          color: slaBadge.color,
                        }}
                      >
                        {slaBadge.label}
                      </span>
                    )}
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        ...getPriorityStyle(wo.priority),
                      }}
                    >
                      {wo.priority}
                    </span>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        ...getWorkOrderStatusStyle(wo.status),
                      }}
                    >
                      {wo.status}
                    </span>
                  </div>
                </div>

                <div style={{ fontSize: '13px', color: '#555', marginBottom: '6px' }}>
                  <strong>Asset:</strong> {wo.asset.name}
                  {wo.asset.location ? ` (${wo.asset.location.name})` : ''}
                  {wo.faultCategory && (
                    <>
                      {' • '}
                      <strong>Category:</strong> {wo.faultCategory}
                    </>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '12px', color: '#777' }}>
                  <div>
                    <strong>Technician:</strong> {formatUserName(wo.assignedTechnician)}
                    {' • '}
                    <strong>Reported by:</strong> {wo.reporter ? formatUserName(wo.reporter) : 'Unknown'}
                    {wo.expectedCompletionAt && (
                      <>
                        {' • '}
                        <strong>Due:</strong> {new Date(wo.expectedCompletionAt).toLocaleDateString()}
                      </>
                    )}
                  </div>
                  <div>
                    {wo._count?.updates ?? 0} update(s) • {new Date(wo.createdAt).toLocaleString()}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}