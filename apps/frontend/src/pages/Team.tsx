import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { OrgRole } from '../context/AuthContext';

interface OrgMember {
  id: string;
  role: OrgRole;
  isSuspended: boolean;
  createdAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string | null;
    phone: string | null;
    phoneVerifiedAt: string | null;
  };
}

interface SharedCredentials {
  heading: string;
  fullName: string;
  role: OrgRole;
  email: string;
  password: string;
}

const STAFF_ROLES: OrgRole[] = ['ADMIN', 'FACILITY_MANAGER', 'TECHNICIAN', 'VIEWER'];
const MANAGER_CREATABLE_ROLES: OrgRole[] = ['TECHNICIAN', 'VIEWER'];

function generateTempPassword(length = 10): string {
  const charset = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
  const values = new Uint32Array(length);
  window.crypto.getRandomValues(values);
  return Array.from(values, (v) => charset[v % charset.length]).join('');
}

export default function Team() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [members, setMembers] = useState<OrgMember[]>([]);
  const [filterTab, setFilterTab] = useState<'ALL' | 'STAFF' | 'TENANTS'>('ALL');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Add staff / worker form state (ADMIN & FACILITY_MANAGER)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<OrgRole>('TECHNICIAN');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');

  // One-time credential handoff card
  const [sharedCreds, setSharedCreds] = useState<SharedCredentials | null>(null);
  const [copiedCreds, setCopiedCreds] = useState(false);

  // Inline password reset state
  const [resetMemberId, setResetMemberId] = useState<string | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState('');

  const isAdmin = user?.orgRole === 'ADMIN';
  const isManager = user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';
  const roleOptions = isAdmin ? STAFF_ROLES : MANAGER_CREATABLE_ROLES;

  useEffect(() => {
    let cancelled = false;

    const fetchMembers = async () => {
      try {
        setLoadError('');
        const response = await api.get<OrgMember[]>('/users/members');
        if (!cancelled) {
          setMembers(response.data);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setLoadError(err.response?.data?.message || 'Failed to load team members.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchMembers();

    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  const handleCopyCredentials = async () => {
    if (!sharedCreds) return;
    const loginUrl = `${window.location.origin}/login`;
    const text = [
      `FixTrace Login Credentials (${user?.organizationName || 'Organization'})`,
      `Name: ${sharedCreds.fullName}`,
      `Role: ${sharedCreds.role}`,
      `Login URL: ${loginUrl}`,
      `Email: ${sharedCreds.email}`,
      `Password: ${sharedCreds.password}`,
      `Please sign in and change your password from your Profile page.`,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedCreds(true);
      setTimeout(() => setCopiedCreds(false), 2500);
    } catch {
      alert(text);
    }
  };

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    const submittedEmail = email.trim().toLowerCase();
    const submittedPassword = password;
    const submittedName = `${firstName.trim()} ${lastName.trim()}`.trim();

    try {
      const response = await api.post<OrgMember>('/users/members', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: submittedEmail,
        password: submittedPassword,
        role,
      });

      setMembers((prev) => [...prev, response.data]);
      setSharedCreds({
        heading: 'Worker Account Created — Share These Login Details',
        fullName: submittedName,
        role: response.data.role,
        email: submittedEmail,
        password: submittedPassword,
      });
      setCopiedCreds(false);

      setFirstName('');
      setLastName('');
      setEmail('');
      setPassword('');
      setShowPassword(false);
      setRole('TECHNICIAN');
    } catch (err: any) {
      setFormError(err.response?.data?.message || 'Failed to add team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (member: OrgMember, fullName: string) => {
    if (resetPasswordValue.length < 6) {
      setResetError('Password must be at least 6 characters.');
      return;
    }

    setResetError('');
    setResetting(true);

    const nextPassword = resetPasswordValue;

    try {
      await api.post(`/users/members/${member.id}/reset-password`, {
        newPassword: nextPassword,
      });

      setSharedCreds({
        heading: 'Password Reset — Share Updated Login Details',
        fullName,
        role: member.role,
        email: member.user.email || '',
        password: nextPassword,
      });
      setCopiedCreds(false);
      setResetMemberId(null);
      setResetPasswordValue('');
    } catch (err: any) {
      setResetError(err.response?.data?.message || 'Failed to reset password.');
    } finally {
      setResetting(false);
    }
  };

  const handleRoleChange = async (memberId: string, newRole: OrgRole) => {
    setActionError('');
    try {
      const response = await api.patch<OrgMember>(`/users/members/${memberId}`, { role: newRole });
      setMembers((prev) => prev.map((m) => (m.id === memberId ? response.data : m)));
    } catch (err: any) {
      setActionError(err.response?.data?.message || 'Failed to update member role.');
    }
  };

  const handleToggleSuspend = async (member: OrgMember, fullName: string) => {
    const nextSuspended = !member.isSuspended;
    const msg = nextSuspended
      ? `Suspend ${fullName}? They will be blocked from signing in and reporting immediately.`
      : `Reactivate ${fullName}?`;
    if (!window.confirm(msg)) return;

    setActionError('');
    try {
      const response = await api.patch<OrgMember>(`/users/members/${member.id}`, {
        isSuspended: nextSuspended,
      });
      setMembers((prev) => prev.map((m) => (m.id === member.id ? response.data : m)));
    } catch (err: any) {
      setActionError(err.response?.data?.message || 'Failed to update suspension status.');
    }
  };

  const handleRemoveMember = async (memberId: string, fullName: string) => {
    if (!window.confirm(`Remove ${fullName} from this organization?`)) return;
    setActionError('');
    try {
      await api.delete(`/users/members/${memberId}`);
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    } catch (err: any) {
      setActionError(err.response?.data?.message || 'Failed to remove member.');
    }
  };

  const staffCount = members.filter((m) => m.role !== 'TENANT').length;
  const tenantCount = members.filter((m) => m.role === 'TENANT').length;

  const visibleMembers = members.filter((m) => {
    if (filterTab === 'STAFF') return m.role !== 'TENANT';
    if (filterTab === 'TENANTS') return m.role === 'TENANT';
    return true;
  });

  const inputStyle = {
    width: '100%',
    padding: '8px',
    border: '1px solid #ccc',
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '980px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Team & Tenants Management</h2>
          <div style={{ fontSize: '14px', color: '#666' }}>{user?.organizationName}</div>
        </div>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ← Back to Dashboard
        </button>
      </div>

      {/* One-Time Credential Handoff Banner */}
      {sharedCreds && (
        <div
          style={{
            border: '2px solid #198754',
            backgroundColor: '#d4edda',
            color: '#155724',
            padding: '16px 20px',
            borderRadius: '8px',
            marginBottom: '24px',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '10px' }}>
            <strong style={{ fontSize: '15px' }}>{sharedCreds.heading}</strong>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                type="button"
                onClick={handleCopyCredentials}
                style={{ padding: '6px 12px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
              >
                {copiedCreds ? 'Copied!' : 'Copy Credentials'}
              </button>
              <button
                type="button"
                onClick={() => setSharedCreds(null)}
                style={{ padding: '6px 10px', backgroundColor: 'transparent', color: '#155724', border: '1px solid #155724', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
              >
                Dismiss
              </button>
            </div>
          </div>

          <div style={{ fontSize: '13px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '6px 16px' }}>
            <div><strong>Worker:</strong> {sharedCreds.fullName} ({sharedCreds.role})</div>
            <div><strong>Login URL:</strong> {window.location.origin}/login</div>
            <div><strong>Email:</strong> {sharedCreds.email}</div>
            <div><strong>Password:</strong> <code style={{ fontWeight: 'bold', fontSize: '14px' }}>{sharedCreds.password}</code></div>
          </div>

          <div style={{ fontSize: '12px', marginTop: '8px' }}>
            This password is shown only once. Ask the worker to sign in and update it from their <strong>Profile</strong> page.
          </div>
        </div>
      )}

      {/* Add Worker / Staff Form (ADMIN & FACILITY_MANAGER) */}
      {isManager && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '28px', backgroundColor: '#f8f9fa' }}>
          <h3 style={{ marginTop: 0 }}>{isAdmin ? 'Add Staff / Worker Account' : 'Create Worker Account'}</h3>
          <p style={{ margin: '-6px 0 14px 0', fontSize: '12px', color: '#666' }}>
            Set an email and temporary password to share with the worker. They will log in at <code>/login</code> to access their profile and assigned work queue.
          </p>
          {formError && <p style={{ color: '#dc3545', marginBottom: '12px', fontSize: '13px' }}>{formError}</p>}

          <form onSubmit={handleAddMember} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>First Name *</label>
                <input
                  type="text"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  required
                  placeholder="Ravi"
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Last Name *</label>
                <input
                  type="text"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  required
                  placeholder="Kumar"
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Login Email *</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="ravi@company.com"
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Role</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as OrgRole)}
                  style={inputStyle}
                >
                  {roleOptions.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '10px', alignItems: 'end', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 240px' }}>
                <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Temporary Password *</label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                  placeholder="Min 6 characters"
                  style={inputStyle}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  setPassword(generateTempPassword());
                  setShowPassword(true);
                }}
                style={{ padding: '9px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}
              >
                Generate
              </button>

              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                style={{ padding: '9px 14px', backgroundColor: '#fff', color: '#333', border: '1px solid #ccc', borderRadius: '4px', cursor: 'pointer', fontSize: '13px' }}
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>

              <button
                type="submit"
                disabled={submitting}
                style={{ padding: '9px 18px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                {submitting ? 'Creating...' : '+ Create Worker Account'}
              </button>
            </div>
          </form>
        </div>
      )}

      {loadError && <p style={{ color: '#dc3545' }}>{loadError}</p>}
      {actionError && <p style={{ color: '#dc3545' }}>{actionError}</p>}

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {([
          { id: 'ALL', label: `All (${members.length})` },
          { id: 'STAFF', label: `Staff (${staffCount})` },
          { id: 'TENANTS', label: `Tenants / OTP (${tenantCount})` },
        ] as const).map((tab) => (
          <button
            key={tab.id}
            onClick={() => setFilterTab(tab.id)}
            style={{
              padding: '7px 14px',
              borderRadius: '4px',
              border: '1px solid #ccc',
              cursor: 'pointer',
              fontSize: '13px',
              fontWeight: 'bold',
              backgroundColor: filterTab === tab.id ? '#0056b3' : '#fff',
              color: filterTab === tab.id ? '#fff' : '#333',
            }}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p>Loading members...</p>
      ) : visibleMembers.length === 0 ? (
        <p style={{ color: '#666' }}>No members in this view yet.</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {visibleMembers.map((member) => {
            const fullName = `${member.user.firstName} ${member.user.lastName}`.trim() || 'Tenant';
            const isSelf = member.user.id === user?.id;
            const isTenant = member.role === 'TENANT';
            const canResetPassword =
              !isSelf &&
              !isTenant &&
              Boolean(member.user.email) &&
              (isAdmin || MANAGER_CREATABLE_ROLES.includes(member.role));
            const isResetOpen = resetMemberId === member.id;

            return (
              <div
                key={member.id}
                style={{
                  border: member.isSuspended ? '1px solid #f5c6cb' : '1px solid #ddd',
                  backgroundColor: member.isSuspended ? '#fff5f5' : '#fff',
                  padding: '16px',
                  borderRadius: '8px',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 'bold', fontSize: '15px', color: '#333' }}>
                      {fullName}{' '}
                      {isSelf && <span style={{ fontSize: '12px', color: '#0056b3' }}>(You)</span>}
                      {member.isSuspended && (
                        <span style={{ marginLeft: '8px', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 'bold', backgroundColor: '#dc3545', color: 'white' }}>
                          SUSPENDED
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '13px', color: '#666' }}>
                      {member.user.email || 'OTP-only account'}
                      {member.user.phone && (
                        <span>
                          {' • '}
                          {member.user.phone}
                          {member.user.phoneVerifiedAt && ' ✓'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    {isAdmin && !isTenant ? (
                      <select
                        value={member.role}
                        onChange={(e) => handleRoleChange(member.id, e.target.value as OrgRole)}
                        style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px', fontWeight: 'bold' }}
                      >
                        {STAFF_ROLES.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <span
                        style={{
                          padding: '4px 10px',
                          borderRadius: '4px',
                          fontSize: '12px',
                          fontWeight: 'bold',
                          backgroundColor: isTenant ? '#d1ecf1' : '#e9ecef',
                          color: isTenant ? '#0c5460' : '#333',
                        }}
                      >
                        {member.role}
                      </span>
                    )}

                    {canResetPassword && (
                      <button
                        type="button"
                        onClick={() => {
                          if (isResetOpen) {
                            setResetMemberId(null);
                            setResetPasswordValue('');
                            setResetError('');
                          } else {
                            setResetMemberId(member.id);
                            setResetPasswordValue(generateTempPassword());
                            setResetError('');
                          }
                        }}
                        style={{ padding: '6px 12px', backgroundColor: '#0d6efd', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        {isResetOpen ? 'Cancel Reset' : 'Reset Password'}
                      </button>
                    )}

                    {isAdmin && !isSelf && (
                      <>
                        <button
                          onClick={() => handleToggleSuspend(member, fullName)}
                          style={{
                            padding: '6px 12px',
                            backgroundColor: member.isSuspended ? '#198754' : '#fd7e14',
                            color: 'white',
                            border: 'none',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '12px',
                          }}
                        >
                          {member.isSuspended ? 'Reactivate' : 'Suspend'}
                        </button>

                        <button
                          onClick={() => handleRemoveMember(member.id, fullName)}
                          style={{ padding: '6px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Remove
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {isResetOpen && (
                  <div style={{ marginTop: '12px', paddingTop: '12px', borderTop: '1px solid #eee', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    {resetError && <span style={{ color: '#dc3545', fontSize: '12px' }}>{resetError}</span>}
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
                      <input
                        type="text"
                        value={resetPasswordValue}
                        onChange={(e) => setResetPasswordValue(e.target.value)}
                        minLength={6}
                        placeholder="New temporary password (min 6 chars)"
                        style={{ flex: '1 1 220px', padding: '7px 10px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px' }}
                      />
                      <button
                        type="button"
                        onClick={() => setResetPasswordValue(generateTempPassword())}
                        style={{ padding: '7px 12px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Regenerate
                      </button>
                      <button
                        type="button"
                        disabled={resetting}
                        onClick={() => handleResetPassword(member, fullName)}
                        style={{ padding: '7px 14px', backgroundColor: '#198754', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px', fontWeight: 'bold' }}
                      >
                        {resetting ? 'Saving...' : 'Save New Password'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}