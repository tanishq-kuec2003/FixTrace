import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import NotificationBell from '../components/NotificationBell';

interface AuditLogEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  summary: string;
  createdAt: string;
  actorUser: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
  } | null;
}

const ENTITY_FILTERS = ['ALL', 'AUTH', 'MEMBER', 'ASSET', 'WORK_ORDER'] as const;

const ACTION_FILTERS = [
  'ALL',
  'AUTH_LOGIN',
  'AUTH_OTP_LOGIN',
  'MEMBER_CREATED',
  'MEMBER_UPDATED',
  'MEMBER_REMOVED',
  'ASSET_CREATED',
  'ASSET_UPDATED',
  'ASSET_DELETED',
  'WORK_ORDER_CREATED',
  'WORK_ORDER_ASSIGNED',
  'WORK_ORDER_RESPONDED',
  'WORK_ORDER_STATUS_CHANGED',
  'SLA_ESCALATED',
] as const;

export default function AuditLogs() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [entityType, setEntityType] = useState<string>('ALL');
  const [action, setAction] = useState<string>('ALL');
  const [search, setSearch] = useState('');

  useEffect(() => {
    let cancelled = false;

    const fetchLogs = async () => {
      try {
        setLoading(true);
        setError('');
        const params: Record<string, string> = { limit: '100' };
        if (entityType !== 'ALL') params.entityType = entityType;
        if (action !== 'ALL') params.action = action;
        if (search.trim()) params.search = search.trim();

        const res = await api.get<AuditLogEntry[]>('/audit-logs', { params });
        if (!cancelled) setLogs(res.data);
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError(err.response?.data?.message || 'Failed to load audit logs.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchLogs();

    return () => {
      cancelled = true;
    };
  }, [entityType, action, search, logout, navigate]);

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1150px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Organization Audit Logs</h2>
          <div style={{ fontSize: '13px', color: '#666' }}>
            {user?.organizationName} • Immutable record of logins, team changes, assets, and SLA escalations
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
          <NotificationBell />
          <button
            onClick={() => navigate('/analytics')}
            style={{ padding: '8px 14px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Analytics
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            ← Dashboard
          </button>
        </div>
      </div>

      {/* Filters */}
      <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', marginBottom: '20px' }}>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search summary text..."
          style={{ flex: '2 1 240px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        />

        <select
          value={entityType}
          onChange={(e) => setEntityType(e.target.value)}
          style={{ flex: '1 1 150px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        >
          {ENTITY_FILTERS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === 'ALL' ? 'All Entities' : opt}
            </option>
          ))}
        </select>

        <select
          value={action}
          onChange={(e) => setAction(e.target.value)}
          style={{ flex: '1 1 200px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        >
          {ACTION_FILTERS.map((opt) => (
            <option key={opt} value={opt}>
              {opt === 'ALL' ? 'All Actions' : opt}
            </option>
          ))}
        </select>
      </div>

      {error && <p style={{ color: '#dc3545' }}>{error}</p>}

      {loading ? (
        <p>Loading audit trail...</p>
      ) : logs.length === 0 ? (
        <div style={{ padding: '28px', border: '1px dashed #ccc', borderRadius: '8px', textAlign: 'center', color: '#666' }}>
          No audit events match your current filters.
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {logs.map((entry) => {
            const actorLabel = entry.actorUser
              ? `${entry.actorUser.firstName} ${entry.actorUser.lastName}`.trim() +
                (entry.actorUser.email
                  ? ` (${entry.actorUser.email})`
                  : entry.actorUser.phone
                  ? ` (${entry.actorUser.phone})`
                  : '')
              : 'System (SLA Worker)';

            const isSla = entry.action === 'SLA_ESCALATED';

            return (
              <div
                key={entry.id}
                style={{
                  border: isSla ? '1px solid #dc3545' : '1px solid #ddd',
                  backgroundColor: isSla ? '#fff5f5' : '#fff',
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
                  <div style={{ marginBottom: '4px' }}>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '2px 7px',
                        borderRadius: '4px',
                        fontSize: '11px',
                        fontWeight: 'bold',
                        backgroundColor: isSla ? '#dc3545' : '#e9ecef',
                        color: isSla ? '#fff' : '#333',
                        marginRight: '8px',
                      }}
                    >
                      {entry.action}
                    </span>
                    <span style={{ fontSize: '14px', color: '#222' }}>{entry.summary}</span>
                  </div>
                  <div style={{ fontSize: '12px', color: '#666' }}>
                    Actor: <strong>{actorLabel}</strong> • Entity: {entry.entityType}
                  </div>
                </div>
                <small style={{ color: '#777', whiteSpace: 'nowrap' }}>
                  {new Date(entry.createdAt).toLocaleString()}
                </small>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}