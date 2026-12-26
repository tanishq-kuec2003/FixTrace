import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';
import type { OrgRole } from '../context/AuthContext';
import {
  ASSIGNABLE_WORK_ORDER_STATUSES,
  formatUserName,
  getPriorityStyle,
  getSlaBadgeInfo,
  getWorkOrderStatusStyle,
} from '../types/workOrder';
import type { WorkOrder, WorkOrderStatus } from '../types/workOrder';
import type {
  TechnicianRecommendation,
  WorkOrderBriefing,
} from '../types/intelligence';

interface OrgMember {
  id: string;
  role: OrgRole;
  isSuspended?: boolean;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
  };
}

function toDateInputValue(isoDate?: string | null): string {
  if (!isoDate) return '';
  return isoDate.slice(0, 10);
}

function isSafeHttpUrl(rawUrl: string): boolean {
  return rawUrl.startsWith('https://') || rawUrl.startsWith('http://');
}

export default function WorkOrderDetails() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user, logout } = useAuth();

  const [workOrder, setWorkOrder] = useState<WorkOrder | null>(null);
  const [assignableMembers, setAssignableMembers] = useState<OrgMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [conflictMessage, setConflictMessage] = useState('');

  const [selectedTechId, setSelectedTechId] = useState('');
  const [assignDueDate, setAssignDueDate] = useState('');
  const [assignNote, setAssignNote] = useState('');
  const [assigning, setAssigning] = useState(false);
  const [assignError, setAssignError] = useState('');

  const [targetStatus, setTargetStatus] = useState<'' | WorkOrderStatus>('');
  const [transitionNote, setTransitionNote] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [transitioning, setTransitioning] = useState(false);
  const [transitionError, setTransitionError] = useState('');

  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [commentError, setCommentError] = useState('');

  const [respondNote, setRespondNote] = useState('');
  const [responding, setResponding] = useState(false);
  const [respondError, setRespondError] = useState('');

  const [briefing, setBriefing] = useState<WorkOrderBriefing | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [briefingError, setBriefingError] = useState('');

  const [recommendations, setRecommendations] = useState<TechnicianRecommendation[]>([]);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const isManager =
    user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';
  const isTenant = user?.orgRole === 'TENANT';
  const backTarget =
    isTenant && user
      ? getRoleHome(user.orgRole)
      : user?.orgRole === 'TECHNICIAN'
      ? '/worker'
      : '/work-orders';
  const backLabel = isTenant
    ? '← My Reports'
    : user?.orgRole === 'TECHNICIAN'
    ? '← My Work Queue'
    : '← Back to Work Orders';

  const applyWorkOrder = useCallback((wo: WorkOrder) => {
    setWorkOrder(wo);
    setSelectedTechId(wo.assignedTechnicianId || '');
    setAssignDueDate(toDateInputValue(wo.expectedCompletionAt));
    setResolutionNotes(wo.resolutionNotes || '');
    setTargetStatus('');
    setTransitionNote('');
    setRespondNote('');
    setRespondError('');
    setBriefing(null);
    setBriefingError('');
  }, []);

  const loadWorkOrder = useCallback(async () => {
    if (!id) return;
    try {
      setLoadError('');
      setConflictMessage('');
      const res = await api.get<WorkOrder>(`/work-orders/${id}`);
      applyWorkOrder(res.data);
    } catch (err: any) {
      if (err.response?.status === 401) {
        logout();
        navigate('/login');
      } else {
        setLoadError(err.response?.data?.message || 'Failed to load work order.');
      }
    } finally {
      setLoading(false);
    }
  }, [id, applyWorkOrder, logout, navigate]);

  useEffect(() => {
    if (!id) {
      navigate(backTarget);
      return;
    }

    loadWorkOrder();

    if (isManager) {
      api
        .get<OrgMember[]>('/users/members')
        .then((res) => {
          const eligible = res.data.filter(
            (m) =>
              !m.isSuspended &&
              ['ADMIN', 'FACILITY_MANAGER', 'TECHNICIAN'].includes(m.role)
          );
          setAssignableMembers(eligible);
        })
        .catch(() => {});
    }
  }, [id, isManager, backTarget, loadWorkOrder, navigate]);

  const workOrderStatus = workOrder?.status;
  const workOrderVersion = workOrder?.version;

  useEffect(() => {
    if (!id || !isManager || !workOrderStatus) return;
    if (!ASSIGNABLE_WORK_ORDER_STATUSES.includes(workOrderStatus)) {
      setRecommendations([]);
      return;
    }

    let cancelled = false;
    setLoadingRecs(true);

    api
      .get<{ recommendations: TechnicianRecommendation[] }>(
        `/intelligence/recommend-technician/${id}`
      )
      .then((res) => {
        if (!cancelled) setRecommendations(res.data.recommendations);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRecs(false);
      });

    return () => {
      cancelled = true;
    };
  }, [id, isManager, workOrderStatus, workOrderVersion]);

  const handleAssign = async (e: FormEvent) => {
    e.preventDefault();
    if (!workOrder || !selectedTechId) return;

    setAssignError('');
    setConflictMessage('');
    setAssigning(true);

    try {
      const res = await api.patch<WorkOrder>(`/work-orders/${workOrder.id}/assign`, {
        assignedTechnicianId: selectedTechId,
        version: workOrder.version,
        expectedCompletionAt: assignDueDate || null,
        notes: assignNote.trim() || null,
      });
      applyWorkOrder(res.data);
      setAssignNote('');
    } catch (err: any) {
      if (err.response?.status === 409) {
        setConflictMessage(
          err.response?.data?.message ||
            'Another user updated this work order. Reload to get the latest version.'
        );
      } else {
        setAssignError(err.response?.data?.message || 'Failed to assign technician.');
      }
    } finally {
      setAssigning(false);
    }
  };

  const handleRespond = async (action: 'ACCEPT' | 'REJECT') => {
    if (!workOrder) return;
    if (action === 'REJECT' && !respondNote.trim()) {
      setRespondError('Please provide a reason when declining an assignment.');
      return;
    }

    setRespondError('');
    setConflictMessage('');
    setResponding(true);

    try {
      const res = await api.patch<WorkOrder>(`/work-orders/${workOrder.id}/respond`, {
        action,
        version: workOrder.version,
        notes: respondNote.trim() || null,
      });
      applyWorkOrder(res.data);
    } catch (err: any) {
      if (err.response?.status === 409) {
        setConflictMessage(
          err.response?.data?.message ||
            'Another user updated this work order. Reload to get the latest version.'
        );
      } else {
        setRespondError(err.response?.data?.message || 'Failed to respond to assignment.');
      }
    } finally {
      setResponding(false);
    }
  };

  const handleStatusTransition = async (e: FormEvent) => {
    e.preventDefault();
    if (!workOrder || !targetStatus) return;

    if (targetStatus === 'RESOLVED' && !resolutionNotes.trim()) {
      setTransitionError('Resolution notes are required when marking a work order as RESOLVED.');
      return;
    }

    if (
      workOrder.status === 'RESOLVED' &&
      targetStatus === 'IN_PROGRESS' &&
      !transitionNote.trim()
    ) {
      setTransitionError('Please explain why verification failed when reopening.');
      return;
    }

    setTransitionError('');
    setConflictMessage('');
    setTransitioning(true);

    try {
      const res = await api.patch<WorkOrder>(`/work-orders/${workOrder.id}/status`, {
        status: targetStatus,
        version: workOrder.version,
        notes: transitionNote.trim() || null,
        ...(targetStatus === 'RESOLVED' ? { resolutionNotes: resolutionNotes.trim() } : {}),
      });
      applyWorkOrder(res.data);
    } catch (err: any) {
      if (err.response?.status === 409) {
        setConflictMessage(
          err.response?.data?.message ||
            'Another user updated this work order. Reload to get the latest version.'
        );
      } else {
        setTransitionError(err.response?.data?.message || 'Status transition failed.');
      }
    } finally {
      setTransitioning(false);
    }
  };

  const handleAddComment = async (e: FormEvent) => {
    e.preventDefault();
    if (!workOrder || !commentText.trim()) return;

    setCommentError('');
    setPostingComment(true);

    try {
      const res = await api.post(`/work-orders/${workOrder.id}/updates`, {
        notes: commentText.trim(),
      });
      setWorkOrder((prev) =>
        prev
          ? {
              ...prev,
              updates: [res.data, ...(prev.updates || [])],
            }
          : prev
      );
      setCommentText('');
    } catch (err: any) {
      setCommentError(err.response?.data?.message || 'Failed to post update.');
    } finally {
      setPostingComment(false);
    }
  };

  const handleGenerateBriefing = async () => {
    if (!workOrder) return;
    setBriefingError('');
    setLoadingBriefing(true);

    try {
      const res = await api.get<WorkOrderBriefing>(
        `/intelligence/work-orders/${workOrder.id}/summary`
      );
      setBriefing(res.data);
    } catch (err: any) {
      setBriefingError(
        err.response?.data?.message || 'Failed to generate fault briefing.'
      );
    } finally {
      setLoadingBriefing(false);
    }
  };

  if (loading) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '960px', margin: '0 auto' }}>
        Loading work order...
      </div>
    );
  }

  if (loadError || !workOrder) {
    return (
      <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '960px', margin: '0 auto' }}>
        <p style={{ color: '#dc3545' }}>{loadError || 'Work order not found.'}</p>
        <button
          onClick={() => navigate(backTarget)}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          {backLabel}
        </button>
      </div>
    );
  }

  const slaBadge = getSlaBadgeInfo(workOrder);
  const allowedNextStatuses = workOrder.allowedNextStatuses || [];
  const canAssign = isManager && ASSIGNABLE_WORK_ORDER_STATUSES.includes(workOrder.status);
  const canRespondAssignment =
    workOrder.status === 'ASSIGNED' &&
    workOrder.assignedTechnicianId === user?.id &&
    !isTenant &&
    user?.orgRole !== 'VIEWER';
  const isTerminal = workOrder.status === 'CLOSED' || workOrder.status === 'REJECTED';
  const isAssignedTech =
    user?.orgRole === 'TECHNICIAN' && workOrder.assignedTechnicianId === user?.id;
  const isReporter = workOrder.reporterId === user?.id;
  const canComment = !isTerminal && (isManager || isAssignedTech || isReporter);
  const isReopening = workOrder.status === 'RESOLVED' && targetStatus === 'IN_PROGRESS';

  const inputStyle = {
    width: '100%',
    padding: '9px 10px',
    border: '1px solid #ccc',
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1000px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
        <button
          onClick={() => navigate(backTarget)}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          {backLabel}
        </button>

        <span style={{ fontSize: '12px', color: '#666' }}>
          Lock Version: <strong>v{workOrder.version}</strong>
        </span>
      </div>

      {conflictMessage && (
        <div
          style={{
            backgroundColor: '#fff3cd',
            border: '1px solid #ffeeba',
            color: '#856404',
            padding: '12px 16px',
            borderRadius: '6px',
            marginBottom: '20px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <span>{conflictMessage}</span>
          <button
            onClick={loadWorkOrder}
            style={{ padding: '6px 12px', backgroundColor: '#856404', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            Reload Latest Version
          </button>
        </div>
      )}

      <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '22px', backgroundColor: '#f8f9fa', marginBottom: '24px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '12px', marginBottom: '12px' }}>
          <h2 style={{ margin: 0, color: '#222' }}>{workOrder.title}</h2>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
            {slaBadge && (
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '4px',
                  fontSize: '12px',
                  fontWeight: 'bold',
                  backgroundColor: slaBadge.backgroundColor,
                  color: slaBadge.color,
                }}
              >
                {slaBadge.label}
              </span>
            )}
            <span style={{ padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold', ...getPriorityStyle(workOrder.priority) }}>
              {workOrder.priority}
            </span>
            <span style={{ padding: '4px 10px', borderRadius: '4px', fontSize: '12px', fontWeight: 'bold', ...getWorkOrderStatusStyle(workOrder.status) }}>
              {workOrder.status}
            </span>
          </div>
        </div>

        <p style={{ margin: '0 0 16px 0', color: '#333', whiteSpace: 'pre-wrap' }}>
          {workOrder.description}
        </p>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px 16px', fontSize: '14px', color: '#555' }}>
          <div>
            <strong>Asset:</strong>{' '}
            {isTenant ? (
              <span>{workOrder.asset.name}</span>
            ) : (
              <Link to={`/assets/${workOrder.asset.id}`}>{workOrder.asset.name}</Link>
            )}{' '}
            ({workOrder.asset.status})
          </div>
          <div>
            <strong>Location:</strong> {workOrder.asset.location?.name || 'Unassigned'}
          </div>
          <div>
            <strong>Department:</strong> {workOrder.asset.department?.name || 'Unassigned'}
          </div>
          <div>
            <strong>Fault Category:</strong> {workOrder.faultCategory || 'N/A'}
          </div>
          <div>
            <strong>Reported By:</strong> {workOrder.reporter ? formatUserName(workOrder.reporter) : 'Unknown'}
          </div>
          <div>
            <strong>Assigned Tech:</strong> {formatUserName(workOrder.assignedTechnician)}
          </div>
          <div>
            <strong>Target Date:</strong>{' '}
            {workOrder.expectedCompletionAt
              ? new Date(workOrder.expectedCompletionAt).toLocaleDateString()
              : 'Not set'}
          </div>
          {workOrder.slaDueAt && (
            <div>
              <strong>SLA Deadline:</strong> {new Date(workOrder.slaDueAt).toLocaleString()}
              {workOrder.slaBreachedAt && (
                <span style={{ color: '#dc3545', fontWeight: 'bold', marginLeft: '6px' }}>
                  (Breached {new Date(workOrder.slaBreachedAt).toLocaleString()})
                </span>
              )}
            </div>
          )}
          <div>
            <strong>Created:</strong> {new Date(workOrder.createdAt).toLocaleString()}
          </div>
          {workOrder.resolvedAt && (
            <div>
              <strong>Resolved:</strong> {new Date(workOrder.resolvedAt).toLocaleString()}
            </div>
          )}
          {workOrder.closedAt && (
            <div>
              <strong>Closed:</strong> {new Date(workOrder.closedAt).toLocaleString()}
            </div>
          )}
        </div>

        {workOrder.resolutionNotes && (
          <div style={{ marginTop: '14px', padding: '12px', backgroundColor: '#d1ecf1', borderRadius: '6px', color: '#0c5460', fontSize: '14px' }}>
            <strong>Resolution Notes:</strong> {workOrder.resolutionNotes}
          </div>
        )}

        {workOrder.evidenceUrls.length > 0 && (
          <div style={{ marginTop: '14px', fontSize: '14px' }}>
            <strong>Evidence Links:</strong>
            <ul style={{ margin: '6px 0 0 0', paddingLeft: '20px' }}>
              {workOrder.evidenceUrls.filter(isSafeHttpUrl).map((url, idx) => (
                <li key={`${url}-${idx}`}>
                  <a href={url} target="_blank" rel="noopener noreferrer">
                    {url}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {!isTenant && (
        <div style={{ border: '1px solid #d0bfff', backgroundColor: '#f8f5ff', borderRadius: '8px', padding: '18px 20px', marginBottom: '24px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: '0 0 2px 0', color: '#4a1d96' }}>Smart Fault Briefing</h3>
              <div style={{ fontSize: '12px', color: '#666' }}>
                Condenses fault history, SLA state, and update notes into a quick technician briefing.
              </div>
            </div>
            <button
              type="button"
              disabled={loadingBriefing}
              onClick={handleGenerateBriefing}
              style={{ padding: '8px 14px', backgroundColor: '#6610f2', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', fontSize: '13px' }}
            >
              {loadingBriefing
                ? 'Analyzing...'
                : briefing
                ? 'Refresh Briefing'
                : 'Generate Briefing'}
            </button>
          </div>

          {briefingError && (
            <p style={{ color: '#dc3545', fontSize: '13px', margin: '10px 0 0 0' }}>
              {briefingError}
            </p>
          )}

          {briefing && (
            <div style={{ marginTop: '14px', paddingTop: '12px', borderTop: '1px solid #e2d9f3' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                <strong style={{ fontSize: '13px', color: '#333' }}>Summary</strong>
                <span style={{ padding: '2px 8px', borderRadius: '4px', fontSize: '11px', backgroundColor: '#e2d9f3', color: '#4a1d96', fontWeight: 'bold' }}>
                  {briefing.source === 'llm' ? 'AI Assisted' : 'Rule Engine'}
                </span>
              </div>
              <p style={{ margin: '0 0 10px 0', fontSize: '14px', color: '#222' }}>
                {briefing.summary}
              </p>

              {briefing.keyFindings.length > 0 && (
                <ul style={{ margin: '0 0 10px 0', paddingLeft: '18px', fontSize: '13px', color: '#444', lineHeight: 1.5 }}>
                  {briefing.keyFindings.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}

              <div style={{ padding: '8px 12px', backgroundColor: '#ffffff', border: '1px solid #e2d9f3', borderRadius: '6px', fontSize: '13px', color: '#222' }}>
                <strong>Recommended Next Step:</strong> {briefing.recommendedNextStep}
              </div>
            </div>
          )}
        </div>
      )}

      {canRespondAssignment && (
        <div style={{ border: '2px solid #0d6efd', backgroundColor: '#f8fbff', borderRadius: '8px', padding: '18px 20px', marginBottom: '24px' }}>
          <h3 style={{ margin: '0 0 6px 0' }}>Respond to Assignment</h3>
          <p style={{ margin: '0 0 12px 0', fontSize: '13px', color: '#555' }}>
            Accept to start repair (sets asset to MAINTENANCE), or decline with a reason to return this ticket to triage.
          </p>
          {respondError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{respondError}</p>}
          <textarea
            value={respondNote}
            onChange={(e) => setRespondNote(e.target.value)}
            rows={2}
            placeholder="Optional note when accepting; REQUIRED reason when declining..."
            style={{ ...inputStyle, marginBottom: '12px' }}
          />
          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <button
              type="button"
              disabled={responding}
              onClick={() => handleRespond('ACCEPT')}
              style={{ padding: '9px 16px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              {responding ? 'Saving...' : 'Accept Job & Start Repair'}
            </button>
            <button
              type="button"
              disabled={responding}
              onClick={() => handleRespond('REJECT')}
              style={{ padding: '9px 16px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              Decline & Return to Manager
            </button>
          </div>
        </div>
      )}

      {(canAssign || allowedNextStatuses.length > 0) && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '20px', marginBottom: '24px' }}>
          {canAssign && (
            <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
              <h3 style={{ marginTop: 0 }}>
                {workOrder.assignedTechnicianId ? 'Reassign Technician' : 'Assign Technician'}
              </h3>
              {assignError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{assignError}</p>}

              {(loadingRecs || recommendations.length > 0) && (
                <div style={{ marginBottom: '14px', padding: '10px 12px', backgroundColor: '#f8fbff', border: '1px solid #cfe2ff', borderRadius: '6px' }}>
                  <div style={{ fontSize: '12px', fontWeight: 'bold', color: '#084298', marginBottom: '8px' }}>
                    Recommended Technicians
                  </div>
                  {loadingRecs ? (
                    <div style={{ fontSize: '12px', color: '#666' }}>Scoring team availability...</div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {recommendations.slice(0, 3).map((rec) => {
                        const isPicked = selectedTechId === rec.userId;
                        return (
                          <div
                            key={rec.userId}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '8px 10px',
                              borderRadius: '4px',
                              backgroundColor: isPicked ? '#e7f1ff' : '#fff',
                              border: isPicked ? '1px solid #0d6efd' : '1px solid #dee2e6',
                            }}
                          >
                            <div style={{ fontSize: '12px' }}>
                              <div style={{ fontWeight: 'bold', color: '#222' }}>
                                {rec.name}{' '}
                                <span style={{ color: '#198754', marginLeft: '4px' }}>
                                  Score {rec.score}/100
                                </span>
                              </div>
                              <div style={{ color: '#555' }}>
                                {rec.reasons.slice(0, 2).join(' • ')}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedTechId(rec.userId)}
                              style={{
                                padding: '5px 10px',
                                backgroundColor: isPicked ? '#0d6efd' : '#e9ecef',
                                color: isPicked ? '#fff' : '#222',
                                border: 'none',
                                borderRadius: '4px',
                                cursor: 'pointer',
                                fontSize: '11px',
                                fontWeight: 'bold',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {isPicked ? 'Selected' : 'Select'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={handleAssign} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                    Assignee *
                  </label>
                  <select
                    value={selectedTechId}
                    onChange={(e) => setSelectedTechId(e.target.value)}
                    required
                    style={inputStyle}
                  >
                    <option value="">Select team member...</option>
                    {assignableMembers.map((m) => (
                      <option key={m.user.id} value={m.user.id}>
                        {m.user.firstName} {m.user.lastName} ({m.role})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                    Target Completion Date
                  </label>
                  <input
                    type="date"
                    value={assignDueDate}
                    onChange={(e) => setAssignDueDate(e.target.value)}
                    style={inputStyle}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                    Assignment Note (optional)
                  </label>
                  <input
                    type="text"
                    value={assignNote}
                    onChange={(e) => setAssignNote(e.target.value)}
                    placeholder="e.g., Check valve seal first"
                    style={inputStyle}
                  />
                </div>

                <button
                  type="submit"
                  disabled={assigning || !selectedTechId}
                  style={{ padding: '10px 14px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', alignSelf: 'flex-start' }}
                >
                  {assigning ? 'Saving...' : workOrder.assignedTechnicianId ? 'Update Assignment' : 'Assign & Dispatch'}
                </button>
              </form>
            </div>
          )}

          {allowedNextStatuses.length > 0 && (
            <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
              <h3 style={{ marginTop: 0 }}>Update Workflow Status</h3>
              {transitionError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{transitionError}</p>}

              <form onSubmit={handleStatusTransition} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <div>
                  <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                    Next Status *
                  </label>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                    {allowedNextStatuses.map((nextStatus) => {
                      const active = targetStatus === nextStatus;
                      return (
                        <button
                          key={nextStatus}
                          type="button"
                          onClick={() => {
                            setTargetStatus(nextStatus);
                            setTransitionError('');
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '4px',
                            border: active ? '2px solid #0056b3' : '1px solid #ccc',
                            backgroundColor: active ? '#e7f1ff' : '#fff',
                            color: '#222',
                            fontWeight: 'bold',
                            fontSize: '12px',
                            cursor: 'pointer',
                          }}
                        >
                          {nextStatus}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {targetStatus === 'RESOLVED' && (
                  <div>
                    <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                      Resolution Notes * (required to resolve)
                    </label>
                    <textarea
                      value={resolutionNotes}
                      onChange={(e) => setResolutionNotes(e.target.value)}
                      required
                      rows={3}
                      placeholder="Summarize root cause, parts replaced, and test result..."
                      style={inputStyle}
                    />
                  </div>
                )}

                {targetStatus && (
                  <div>
                    <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                      {isReopening ? 'Reason for Reopening * (required)' : 'Transition Note (optional)'}
                    </label>
                    <textarea
                      value={transitionNote}
                      onChange={(e) => setTransitionNote(e.target.value)}
                      required={isReopening}
                      rows={2}
                      placeholder={
                        isReopening
                          ? 'Describe why verification failed...'
                          : 'Add context for the audit log...'
                      }
                      style={inputStyle}
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={transitioning || !targetStatus}
                  style={{
                    padding: '10px 14px',
                    backgroundColor: targetStatus ? '#28a745' : '#adb5bd',
                    color: 'white',
                    border: 'none',
                    borderRadius: '4px',
                    cursor: targetStatus ? 'pointer' : 'not-allowed',
                    fontWeight: 'bold',
                    alignSelf: 'flex-start',
                  }}
                >
                  {transitioning
                    ? 'Updating...'
                    : targetStatus
                    ? `Move to ${targetStatus}`
                    : 'Select a target status'}
                </button>
              </form>
            </div>
          )}
        </div>
      )}

      {canComment && (
        <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px', marginBottom: '24px' }}>
          <h3 style={{ marginTop: 0 }}>Post Progress Update</h3>
          {commentError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{commentError}</p>}

          <form onSubmit={handleAddComment} style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <textarea
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              required
              rows={2}
              placeholder="Share inspection findings, waiting on spare parts, etc..."
              style={inputStyle}
            />
            <button
              type="submit"
              disabled={postingComment}
              style={{ padding: '8px 14px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', alignSelf: 'flex-start' }}
            >
              {postingComment ? 'Posting...' : 'Add Update Note'}
            </button>
          </form>
        </div>
      )}

      <h3>Activity & Audit Trail ({workOrder.updates?.length ?? 0})</h3>
      {!workOrder.updates || workOrder.updates.length === 0 ? (
        <p style={{ color: '#666' }}>No activity recorded yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {workOrder.updates.map((entry) => {
            const isStatusChange = entry.oldStatus !== entry.newStatus;
            return (
              <div
                key={entry.id}
                style={{ border: '1px solid #ddd', borderRadius: '6px', padding: '14px 16px', backgroundColor: '#fff' }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', marginBottom: '6px' }}>
                  <div style={{ fontSize: '13px' }}>
                    <strong>{entry.changedByUser ? formatUserName(entry.changedByUser) : 'System'}</strong>{' '}
                    {isStatusChange ? (
                      <>
                        moved status{' '}
                        <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(entry.oldStatus) }}>
                          {entry.oldStatus}
                        </span>{' '}
                        →{' '}
                        <span style={{ padding: '2px 6px', borderRadius: '4px', fontSize: '11px', fontWeight: 'bold', ...getWorkOrderStatusStyle(entry.newStatus) }}>
                          {entry.newStatus}
                        </span>
                      </>
                    ) : (
                      <span style={{ color: '#666' }}>added an update ({entry.newStatus})</span>
                    )}
                  </div>
                  <small style={{ color: '#888' }}>
                    {new Date(entry.createdAt).toLocaleString()}
                  </small>
                </div>

                {entry.notes && (
                  <p style={{ margin: 0, fontSize: '14px', color: '#444', whiteSpace: 'pre-wrap' }}>
                    {entry.notes}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}