import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { OrgRole } from '../context/AuthContext';

interface OrgMember {
  id: string;
  role: OrgRole;
  createdAt: string;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
}

const ORG_ROLES: OrgRole[] = ['ADMIN', 'FACILITY_MANAGER', 'TECHNICIAN', 'VIEWER'];

export default function Team() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [members, setMembers] = useState<OrgMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Add member form state (ADMIN only)
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<OrgRole>('TECHNICIAN');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [actionError, setActionError] = useState('');

  const isAdmin = user?.orgRole === 'ADMIN';

  useEffect(() => {
    let cancelled = false;

    const fetchMembers = async () => {
      try {
        setLoadError('');
        const response = await api.get('/users/members');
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

  const handleAddMember = async (e: FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);

    try {
      const response = await api.post('/users/members', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        password,
        role,
      });

      setMembers((prev) => [...prev, response.data]);
      setFirstName('');
      setLastName('');
      setEmail('');
      setPassword('');
      setRole('TECHNICIAN');
    } catch (err: any) {
      setFormError(err.response?.data?.message || 'Failed to add team member.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (memberId: string, newRole: OrgRole) => {
    setActionError('');
    try {
      const response = await api.patch(`/users/members/${memberId}`, { role: newRole });
      setMembers((prev) => prev.map((m) => (m.id === memberId ? response.data : m)));
    } catch (err: any) {
      setActionError(err.response?.data?.message || 'Failed to update member role.');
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

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '960px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Team & Role Management</h2>
          <div style={{ fontSize: '14px', color: '#666' }}>{user?.organizationName}</div>
        </div>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ← Back to Dashboard
        </button>
      </div>

      {isAdmin && (
        <div style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', marginBottom: '30px', backgroundColor: '#f8f9fa' }}>
          <h3 style={{ marginTop: 0 }}>Add Organization Member</h3>
          {formError && <p style={{ color: '#dc3545', marginBottom: '12px' }}>{formError}</p>}

          <form onSubmit={handleAddMember} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '12px', alignItems: 'end' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>First Name</label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                placeholder="Jane"
                style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Last Name</label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                required
                placeholder="Doe"
                style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="jane@company.com"
                style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Temporary Password</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                minLength={6}
                placeholder="Min 6 chars"
                style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '4px', fontSize: '13px' }}>Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as OrgRole)}
                style={{ width: '100%', padding: '8px', border: '1px solid #ccc', borderRadius: '4px', boxSizing: 'border-box' }}
              >
                {ORG_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="submit"
              disabled={submitting}
              style={{ padding: '9px 16px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
            >
              {submitting ? 'Adding...' : '+ Add Member'}
            </button>
          </form>
        </div>
      )}

      {loadError && <p style={{ color: '#dc3545' }}>{loadError}</p>}
      {actionError && <p style={{ color: '#dc3545' }}>{actionError}</p>}

      <h3>Members ({members.length})</h3>
      {loading ? (
        <p>Loading team members...</p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {members.map((member) => {
            const fullName = `${member.user.firstName} ${member.user.lastName}`;
            const isSelf = member.user.id === user?.id;

            return (
              <div
                key={member.id}
                style={{
                  border: '1px solid #ddd',
                  padding: '16px',
                  borderRadius: '8px',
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
                  </div>
                  <div style={{ fontSize: '13px', color: '#666' }}>{member.user.email}</div>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  {isAdmin ? (
                    <select
                      value={member.role}
                      onChange={(e) => handleRoleChange(member.id, e.target.value as OrgRole)}
                      style={{ padding: '6px 10px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '13px', fontWeight: 'bold' }}
                    >
                      {ORG_ROLES.map((r) => (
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
                        backgroundColor: '#e9ecef',
                        color: '#333',
                      }}
                    >
                      {member.role}
                    </span>
                  )}

                  {isAdmin && !isSelf && (
                    <button
                      onClick={() => handleRemoveMember(member.id, fullName)}
                      style={{ padding: '6px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}