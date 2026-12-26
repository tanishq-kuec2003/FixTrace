import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { QRCodeSVG } from 'qrcode.react';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import {
  getHealthGradeStyle,
  getRiskBadgeStyle,
} from '../types/intelligence';
import type { DigitalAssetPassport, WarrantyStatus } from '../types/intelligence';
import {
  getPriorityStyle,
  getWorkOrderStatusStyle,
} from '../types/workOrder';

function formatDate(iso?: string | null): string {
  if (!iso) return 'N/A';
  return new Date(iso).toLocaleDateString();
}

function formatWarrantyLabel(warranty: WarrantyStatus): {
  text: string;
  color: string;
} {
  switch (warranty.state) {
    case 'ACTIVE':
      return {
        text: `Active (${warranty.daysRemaining}d left)`,
        color: '#155724',
      };
    case 'EXPIRING_SOON':
      return {
        text: `Expiring Soon (${warranty.daysRemaining}d left)`,
        color: '#856404',
      };
    case 'EXPIRED':
      return {
        text: `Expired (${Math.abs(warranty.daysRemaining ?? 0)}d ago)`,
        color: '#dc3545',
      };
    case 'UNKNOWN':
    default:
      return { text: 'Not Recorded', color: '#666' };
  }
}

export default function AssetPassport() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { logout } = useAuth();

  const [passport, setPassport] = useState<DigitalAssetPassport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) {
      navigate('/dashboard');
      return;
    }

    let cancelled = false;

    const loadPassport = async () => {
      try {
        setError('');
        const res = await api.get<DigitalAssetPassport>(
          `/intelligence/passport/${id}`
        );
        if (!cancelled) setPassport(res.data);
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError(
            err.response?.data?.message || 'Failed to load Digital Asset Passport.'
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadPassport();

    return () => {
      cancelled = true;
    };
  }, [id, logout, navigate]);

  if (loading) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1000px', margin: '0 auto' }}>
        Generating Digital Asset Passport...
      </div>
    );
  }

  if (error || !passport) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1000px', margin: '0 auto' }}>
        <p style={{ color: '#dc3545' }}>{error || 'Passport not found.'}</p>
        <button
          onClick={() => navigate(id ? `/assets/${id}` : '/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ← Back
        </button>
      </div>
    );
  }

  const { asset, warranty, health, reliability, recurringFailure, preventivePlan, history, workOrders } = passport;
  const gradeStyle = getHealthGradeStyle(health.grade);
  const warrantyDisplay = formatWarrantyLabel(warranty);
  const qrUrl = `${window.location.origin}/report/${asset.qrCodeId}`;

  return (
    <div style={{ padding: '32px 24px', fontFamily: 'sans-serif', maxWidth: '1040px', margin: '0 auto', color: '#222' }}>
      <style>{`
        @media print {
          .no-print { display: none !important; }
          .print-section { break-inside: avoid; page-break-inside: avoid; }
          body { margin: 0; }
        }
      `}</style>

      {/* Top Navigation & Print Bar */}
      <div
        className="no-print"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '10px',
          marginBottom: '20px',
        }}
      >
        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => navigate(`/assets/${asset.id}`)}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            ← Asset Details
          </button>
          <button
            onClick={() => navigate('/dashboard')}
            style={{ padding: '8px 14px', backgroundColor: '#e9ecef', color: '#333', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer' }}
          >
            Dashboard
          </button>
        </div>

        <button
          onClick={() => window.print()}
          style={{ padding: '9px 18px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
        >
          Print / Save PDF
        </button>
      </div>

      {/* Passport Header Banner */}
      <div
        className="print-section"
        style={{
          border: '2px solid #343a40',
          borderRadius: '10px',
          padding: '22px',
          backgroundColor: '#f8f9fa',
          marginBottom: '20px',
          display: 'grid',
          gridTemplateColumns: 'minmax(0, 1fr) auto',
          gap: '20px',
          alignItems: 'center',
        }}
      >
        <div>
          <div style={{ fontSize: '12px', fontWeight: 'bold', letterSpacing: '1px', textTransform: 'uppercase', color: '#555', marginBottom: '4px' }}>
            FixTrace Digital Asset Passport • {asset.organizationName}
          </div>
          <h1 style={{ margin: '0 0 8px 0', fontSize: '26px' }}>{asset.name}</h1>
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap', alignItems: 'center', fontSize: '13px' }}>
            <span style={{ padding: '3px 10px', borderRadius: '4px', backgroundColor: '#dee2e6', fontWeight: 'bold' }}>
              {asset.status}
            </span>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: '4px',
                fontWeight: 'bold',
                backgroundColor: gradeStyle.backgroundColor,
                color: gradeStyle.color,
                border: `1px solid ${gradeStyle.border}`,
              }}
            >
              Health Grade {health.grade} ({health.score}/100)
            </span>
            <span style={{ color: '#666' }}>
              Generated {new Date().toLocaleDateString()}
            </span>
          </div>
          <div style={{ marginTop: '10px', fontSize: '12px', color: '#666' }}>
            Passport ID: <code>{asset.id}</code> • QR ID: <code>{asset.qrCodeId}</code>
          </div>
        </div>

        <div style={{ textAlign: 'center', padding: '10px', backgroundColor: '#fff', border: '1px solid #ddd', borderRadius: '6px' }}>
          <QRCodeSVG value={qrUrl} size={108} level="M" />
          <div style={{ fontSize: '10px', color: '#666', marginTop: '4px' }}>Scan to Report Fault</div>
        </div>
      </div>

      {/* Recurring Failure Alert Banner */}
      {recurringFailure && (
        <div
          className="print-section"
          style={{
            border: '1px solid #dc3545',
            backgroundColor: '#fff5f5',
            color: '#721c24',
            borderRadius: '8px',
            padding: '14px 18px',
            marginBottom: '20px',
          }}
        >
          <strong style={{ display: 'block', marginBottom: '4px' }}>
            Recurring Failure Flag ({recurringFailure.severity}) — {recurringFailure.faultCount} faults in the last {recurringFailure.windowDays} days
          </strong>
          <div style={{ fontSize: '13px' }}>
            Top failure categories:{' '}
            {recurringFailure.topFaultCategories
              .map((c) => `${c.category} (${c.count})`)
              .join(', ')}{' '}
            • Suggested preventive check interval: every{' '}
            <strong>{recurringFailure.suggestedIntervalDays} days</strong>.
          </div>
        </div>
      )}

      {/* Reliability & Warranty KPI Strip */}
      <div
        className="print-section"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
          gap: '12px',
          marginBottom: '22px',
        }}
      >
        <div style={{ padding: '14px', borderRadius: '8px', border: `1px solid ${gradeStyle.border}`, backgroundColor: gradeStyle.backgroundColor }}>
          <div style={{ fontSize: '12px', color: gradeStyle.color }}>Asset Health Score</div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: gradeStyle.color }}>
            {health.score} / 100 ({health.grade})
          </div>
        </div>

        <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#fff' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>Warranty Status</div>
          <div style={{ fontSize: '16px', fontWeight: 'bold', color: warrantyDisplay.color, marginTop: '4px' }}>
            {warrantyDisplay.text}
          </div>
        </div>

        <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#fff' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>Total Est. Downtime</div>
          <div style={{ fontSize: '22px', fontWeight: 'bold' }}>
            {reliability.totalDowntimeHours}h
          </div>
        </div>

        <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#fff' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>MTTR (Avg Repair)</div>
          <div style={{ fontSize: '22px', fontWeight: 'bold' }}>
            {reliability.mttrHours !== null ? `${reliability.mttrHours}h` : 'N/A'}
          </div>
        </div>

        <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#fff' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>MTBF (Avg Uptime Gap)</div>
          <div style={{ fontSize: '22px', fontWeight: 'bold' }}>
            {reliability.mtbfHours !== null ? `${reliability.mtbfHours}h` : 'N/A'}
          </div>
        </div>
      </div>

      {/* Equipment Specifications */}
      <div
        className="print-section"
        style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '18px 20px', marginBottom: '22px' }}
      >
        <h3 style={{ marginTop: 0 }}>Equipment Specifications</h3>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px 16px', fontSize: '14px', color: '#444' }}>
          <div><strong>Category:</strong> {asset.category}</div>
          <div><strong>Serial Number:</strong> {asset.serialNumber || 'N/A'}</div>
          <div><strong>Manufacturer:</strong> {asset.manufacturer || 'N/A'}</div>
          <div><strong>Model Number:</strong> {asset.modelNumber || 'N/A'}</div>
          <div><strong>Location:</strong> {asset.location?.name || 'Unassigned'}</div>
          <div><strong>Department:</strong> {asset.department?.name || 'Unassigned'}</div>
          <div><strong>Purchase Date:</strong> {formatDate(asset.purchaseDate)}</div>
          <div><strong>Warranty Expiry:</strong> {formatDate(asset.warrantyExpiry)}</div>
          <div><strong>Registered:</strong> {formatDate(asset.createdAt)}</div>
        </div>
      </div>

      {/* Health Score Breakdown + Preventive Maintenance Plan */}
      <div
        className="print-section"
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))',
          gap: '18px',
          marginBottom: '22px',
        }}
      >
        <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '18px 20px' }}>
          <h3 style={{ marginTop: 0 }}>Health Score Factors</h3>
          <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '14px', color: '#444', lineHeight: 1.6 }}>
            {health.factors.map((factor, idx) => (
              <li key={idx}>{factor}</li>
            ))}
          </ul>
        </div>

        <div style={{ border: '1px solid #b6d4fe', backgroundColor: '#f8fbff', borderRadius: '8px', padding: '18px 20px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginBottom: '8px' }}>
            <h3 style={{ margin: 0 }}>Preventive Maintenance Plan</h3>
            <div style={{ display: 'flex', gap: '6px' }}>
              <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getRiskBadgeStyle(preventivePlan.riskLevel) }}>
                {preventivePlan.riskLevel} RISK
              </span>
              <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', backgroundColor: '#e9ecef', color: '#495057' }}>
                {preventivePlan.source === 'llm' ? 'AI Generated' : 'Rule Engine'}
              </span>
            </div>
          </div>

          <p style={{ margin: '0 0 8px 0', fontSize: '13px', color: '#333' }}>
            {preventivePlan.summary}
          </p>
          <div style={{ fontSize: '13px', marginBottom: '8px', color: '#084298' }}>
            <strong>Recommended Inspection Cycle:</strong> Every {preventivePlan.recommendedIntervalDays} days
          </div>
          <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '13px', color: '#333', lineHeight: 1.5 }}>
            {preventivePlan.recommendations.map((rec, idx) => (
              <li key={idx}>{rec}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Complete Work Order Ledger */}
      <div
        className="print-section"
        style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '18px 20px', marginBottom: '22px' }}
      >
        <h3 style={{ marginTop: 0 }}>Work Order Ledger ({workOrders.length})</h3>
        {workOrders.length === 0 ? (
          <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
            No maintenance work orders recorded for this asset yet.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '2px solid #dee2e6', textAlign: 'left', color: '#555' }}>
                  <th style={{ padding: '8px 6px' }}>Date</th>
                  <th style={{ padding: '8px 6px' }}>Title / Resolution</th>
                  <th style={{ padding: '8px 6px' }}>Category</th>
                  <th style={{ padding: '8px 6px' }}>Priority</th>
                  <th style={{ padding: '8px 6px' }}>Status</th>
                  <th style={{ padding: '8px 6px' }}>Technician</th>
                </tr>
              </thead>
              <tbody>
                {workOrders.map((wo) => (
                  <tr key={wo.id} style={{ borderBottom: '1px solid #eee' }}>
                    <td style={{ padding: '8px 6px', whiteSpace: 'nowrap' }}>
                      {new Date(wo.createdAt).toLocaleDateString()}
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <Link to={`/work-orders/${wo.id}`} style={{ fontWeight: 'bold', color: '#0056b3', textDecoration: 'none' }}>
                        {wo.title}
                      </Link>
                      {wo.resolutionNotes && (
                        <div style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>
                          Fix: {wo.resolutionNotes}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '8px 6px', color: '#555' }}>{wo.faultCategory || '—'}</td>
                    <td style={{ padding: '8px 6px' }}>
                      <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getPriorityStyle(wo.priority) }}>
                        {wo.priority}
                      </span>
                    </td>
                    <td style={{ padding: '8px 6px' }}>
                      <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(wo.status) }}>
                        {wo.status}
                      </span>
                    </td>
                    <td style={{ padding: '8px 6px', color: '#555' }}>
                      {wo.assignedTechnician
                        ? `${wo.assignedTechnician.firstName} ${wo.assignedTechnician.lastName}`.trim()
                        : 'Unassigned'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Asset Lifecycle Timeline */}
      <div
        className="print-section"
        style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '18px 20px' }}
      >
        <h3 style={{ marginTop: 0 }}>Lifecycle Event History ({history.length})</h3>
        {history.length === 0 ? (
          <p style={{ color: '#666', fontSize: '14px', marginBottom: 0 }}>
            No lifecycle events recorded yet.
          </p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {history.map((event) => (
              <div
                key={event.id}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '8px 12px',
                  backgroundColor: '#f8f9fa',
                  borderRadius: '6px',
                  fontSize: '13px',
                }}
              >
                <div>
                  <span style={{ display: 'inline-block', padding: '2px 6px', borderRadius: '4px', backgroundColor: '#dee2e6', fontWeight: 'bold', fontSize: '11px', marginRight: '8px' }}>
                    {event.eventType}
                  </span>
                  <span>{event.description}</span>
                </div>
                <small style={{ color: '#777', whiteSpace: 'nowrap' }}>
                  {new Date(event.timestamp).toLocaleString()}
                </small>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}