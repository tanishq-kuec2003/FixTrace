import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../lib/api';
import { getRoleHome, useAuth } from '../context/AuthContext';

export default function Profile() {
  const { user, refreshUser, logout } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const isSetupMode = searchParams.get('setup') === '1';

  const [firstName, setFirstName] = useState(user?.firstName || '');
  const [lastName, setLastName] = useState(user?.lastName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState('');
  const [profileError, setProfileError] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState('');
  const [passwordError, setPasswordError] = useState('');

  useEffect(() => {
    if (user) {
      setFirstName(user.firstName === 'Tenant' && isSetupMode ? '' : user.firstName);
      setLastName(user.lastName || '');
      setPhone(user.phone || '');
    }
  }, [user, isSetupMode]);

  if (!user) return null;

  const isTenant = user.orgRole === 'TENANT';
  const hasPasswordAuth = Boolean(user.email) && !isTenant;

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError('');
    setProfileMessage('');
    setSavingProfile(true);

    try {
      await api.patch('/users/me', {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        ...(isTenant ? {} : { phone: phone.trim() || null }),
      });

      await refreshUser();
      setProfileMessage('Profile updated successfully.');

      if (isSetupMode) {
        navigate(getRoleHome(user.orgRole), { replace: true });
      }
    } catch (err: any) {
      setProfileError(err.response?.data?.message || 'Failed to update profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError('');
    setPasswordMessage('');

    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }

    setSavingPassword(true);

    try {
      await api.post('/users/me/password', {
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordMessage('Password changed successfully.');
    } catch (err: any) {
      setPasswordError(err.response?.data?.message || 'Failed to update password.');
    } finally {
      setSavingPassword(false);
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
    <div style={{ padding: '36px 24px', fontFamily: 'sans-serif', maxWidth: '720px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '22px', flexWrap: 'wrap', gap: '10px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>My Profile</h2>
          <div style={{ fontSize: '13px', color: '#666' }}>
            {user.organizationName} •{' '}
            <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#e9ecef', fontWeight: 'bold', fontSize: '11px' }}>
              {user.orgRole}
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px' }}>
          <button
            onClick={() => navigate(getRoleHome(user.orgRole))}
            style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            ← Back to Home
          </button>
          <button
            onClick={() => {
              logout();
              navigate(isTenant ? '/tenant-login' : '/login');
            }}
            style={{ padding: '8px 14px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Logout
          </button>
        </div>
      </div>

      {/* Activity Summary */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '12px', marginBottom: '24px' }}>
        {!isTenant && user.orgRole !== 'VIEWER' && (
          <>
            <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
              <div style={{ fontSize: '12px', color: '#856404' }}>Active Assigned Jobs</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#856404' }}>{user.stats.assignedActiveCount}</div>
            </div>
            <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #c3e6cb', backgroundColor: '#d4edda' }}>
              <div style={{ fontSize: '12px', color: '#155724' }}>Completed Repairs</div>
              <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#155724' }}>{user.stats.completedByMeCount}</div>
            </div>
          </>
        )}
        <div style={{ padding: '14px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
          <div style={{ fontSize: '12px', color: '#666' }}>Fault Reports Submitted</div>
          <div style={{ fontSize: '24px', fontWeight: 'bold', color: '#333' }}>{user.stats.reportedByMeCount}</div>
        </div>
      </div>

      {/* Profile Form */}
      <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px', marginBottom: '24px' }}>
        <h3 style={{ marginTop: 0 }}>{isSetupMode ? 'Complete Your Profile' : 'Personal Information'}</h3>

        {profileError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{profileError}</p>}
        {profileMessage && <p style={{ color: '#155724', fontSize: '13px' }}>{profileMessage}</p>}

        <form onSubmit={handleSaveProfile} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                First Name *
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                required
                placeholder="Your first name"
                style={inputStyle}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                Last Name
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Your last name"
                style={inputStyle}
              />
            </div>
          </div>

          {user.email && (
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                Email (login ID)
              </label>
              <input type="email" value={user.email} disabled style={{ ...inputStyle, backgroundColor: '#f1f3f5' }} />
            </div>
          )}

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
              Mobile Number {isTenant && <span style={{ color: '#198754', fontWeight: 'normal' }}>(Verified via OTP)</span>}
            </label>
            {isTenant ? (
              <input
                type="text"
                value={user.phone || 'Not linked'}
                disabled
                style={{ ...inputStyle, backgroundColor: '#f1f3f5' }}
              />
            ) : (
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="Optional: 9876543210 or +919876543210"
                style={inputStyle}
              />
            )}
          </div>

          <button
            type="submit"
            disabled={savingProfile}
            style={{ padding: '10px 18px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', alignSelf: 'flex-start' }}
          >
            {savingProfile ? 'Saving...' : isSetupMode ? 'Save & Continue' : 'Save Profile'}
          </button>
        </form>
      </div>

      {/* Password Change (Email/Password Staff Only) */}
      {hasPasswordAuth && (
        <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
          <h3 style={{ marginTop: 0 }}>Change Password</h3>

          {passwordError && <p style={{ color: '#dc3545', fontSize: '13px' }}>{passwordError}</p>}
          {passwordMessage && <p style={{ color: '#155724', fontSize: '13px' }}>{passwordMessage}</p>}

          <form onSubmit={handleChangePassword} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                Current Password *
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                required
                style={inputStyle}
              />
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
              <div>
                <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                  New Password *
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={6}
                  style={inputStyle}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontWeight: 'bold', fontSize: '13px', marginBottom: '4px' }}>
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={6}
                  style={inputStyle}
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              style={{ padding: '10px 18px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold', alignSelf: 'flex-start' }}
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}