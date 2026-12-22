import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';
import type { InfrastructureItem } from '../types/asset';

export default function Infrastructure() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [locations, setLocations] = useState<InfrastructureItem[]>([]);
  const [departments, setDepartments] = useState<InfrastructureItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [newLocation, setNewLocation] = useState('');
  const [newDepartment, setNewDepartment] = useState('');
  const [savingLocation, setSavingLocation] = useState(false);
  const [savingDepartment, setSavingDepartment] = useState(false);

  const isAdmin = user?.orgRole === 'ADMIN';

  useEffect(() => {
    let cancelled = false;

    const fetchAll = async () => {
      try {
        setError('');
        const [locRes, deptRes] = await Promise.all([
          api.get('/locations'),
          api.get('/departments'),
        ]);
        if (!cancelled) {
          setLocations(locRes.data);
          setDepartments(deptRes.data);
        }
      } catch (err: any) {
        if (cancelled) return;
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError(err.response?.data?.message || 'Failed to load locations and departments.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchAll();

    return () => {
      cancelled = true;
    };
  }, [logout, navigate]);

  const handleAddLocation = async (e: FormEvent) => {
    e.preventDefault();
    const name = newLocation.trim();
    if (!name) return;

    setSavingLocation(true);
    setError('');
    try {
      const res = await api.post('/locations', { name });
      setLocations((prev) =>
        [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewLocation('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to add location.');
    } finally {
      setSavingLocation(false);
    }
  };

  const handleRenameLocation = async (item: InfrastructureItem) => {
    const nextName = window.prompt('Rename location:', item.name);
    if (!nextName || nextName.trim() === item.name) return;

    setError('');
    try {
      const res = await api.put(`/locations/${item.id}`, { name: nextName.trim() });
      setLocations((prev) =>
        prev
          .map((loc) => (loc.id === item.id ? res.data : loc))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to rename location.');
    }
  };

  const handleDeleteLocation = async (item: InfrastructureItem) => {
    const count = item._count?.assets ?? 0;
    const msg =
      count > 0
        ? `Delete "${item.name}"? ${count} assigned asset(s) will become unassigned.`
        : `Delete location "${item.name}"?`;
    if (!window.confirm(msg)) return;

    setError('');
    try {
      await api.delete(`/locations/${item.id}`);
      setLocations((prev) => prev.filter((loc) => loc.id !== item.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to delete location.');
    }
  };

  const handleAddDepartment = async (e: FormEvent) => {
    e.preventDefault();
    const name = newDepartment.trim();
    if (!name) return;

    setSavingDepartment(true);
    setError('');
    try {
      const res = await api.post('/departments', { name });
      setDepartments((prev) =>
        [...prev, res.data].sort((a, b) => a.name.localeCompare(b.name))
      );
      setNewDepartment('');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to add department.');
    } finally {
      setSavingDepartment(false);
    }
  };

  const handleRenameDepartment = async (item: InfrastructureItem) => {
    const nextName = window.prompt('Rename department:', item.name);
    if (!nextName || nextName.trim() === item.name) return;

    setError('');
    try {
      const res = await api.put(`/departments/${item.id}`, { name: nextName.trim() });
      setDepartments((prev) =>
        prev
          .map((dept) => (dept.id === item.id ? res.data : dept))
          .sort((a, b) => a.name.localeCompare(b.name))
      );
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to rename department.');
    }
  };

  const handleDeleteDepartment = async (item: InfrastructureItem) => {
    const count = item._count?.assets ?? 0;
    const msg =
      count > 0
        ? `Delete "${item.name}"? ${count} assigned asset(s) will become unassigned.`
        : `Delete department "${item.name}"?`;
    if (!window.confirm(msg)) return;

    setError('');
    try {
      await api.delete(`/departments/${item.id}`);
      setDepartments((prev) => prev.filter((dept) => dept.id !== item.id));
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to delete department.');
    }
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1050px', margin: '0 auto' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>Locations & Departments</h2>
          <div style={{ fontSize: '14px', color: '#666' }}>{user?.organizationName}</div>
        </div>
        <button
          onClick={() => navigate('/dashboard')}
          style={{ padding: '8px 14px', backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
        >
          ← Back to Dashboard
        </button>
      </div>

      {error && (
        <div style={{ backgroundColor: '#ffe6e6', color: '#c82333', padding: '10px 14px', borderRadius: '4px', marginBottom: '20px' }}>
          {error}
        </div>
      )}

      {loading ? (
        <p>Loading organization infrastructure...</p>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '24px' }}>
          {/* Locations Panel */}
          <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
            <h3 style={{ marginTop: 0 }}>Locations ({locations.length})</h3>
            <form onSubmit={handleAddLocation} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input
                type="text"
                value={newLocation}
                onChange={(e) => setNewLocation(e.target.value)}
                required
                placeholder="e.g., Building A - Floor 2"
                style={{ flex: 1, padding: '8px 10px', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              <button
                type="submit"
                disabled={savingLocation}
                style={{ padding: '8px 14px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                {savingLocation ? '...' : '+ Add'}
              </button>
            </form>

            {locations.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px' }}>No locations added yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {locations.map((loc) => (
                  <div
                    key={loc.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid #eee', borderRadius: '6px', backgroundColor: '#f8f9fa' }}
                  >
                    <div>
                      <div style={{ fontWeight: 'bold', color: '#333' }}>{loc.name}</div>
                      <div style={{ fontSize: '12px', color: '#666' }}>
                        {loc._count?.assets ?? 0} asset(s)
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => handleRenameLocation(loc)}
                        style={{ padding: '4px 10px', backgroundColor: '#ffc107', color: '#333', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Rename
                      </button>
                      {isAdmin && (
                        <button
                          onClick={() => handleDeleteLocation(loc)}
                          style={{ padding: '4px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Departments Panel */}
          <div style={{ border: '1px solid #ddd', borderRadius: '8px', padding: '20px' }}>
            <h3 style={{ marginTop: 0 }}>Departments ({departments.length})</h3>
            <form onSubmit={handleAddDepartment} style={{ display: 'flex', gap: '8px', marginBottom: '16px' }}>
              <input
                type="text"
                value={newDepartment}
                onChange={(e) => setNewDepartment(e.target.value)}
                required
                placeholder="e.g., Assembly Line, Utilities"
                style={{ flex: 1, padding: '8px 10px', border: '1px solid #ccc', borderRadius: '4px' }}
              />
              <button
                type="submit"
                disabled={savingDepartment}
                style={{ padding: '8px 14px', backgroundColor: '#28a745', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
              >
                {savingDepartment ? '...' : '+ Add'}
              </button>
            </form>

            {departments.length === 0 ? (
              <p style={{ color: '#666', fontSize: '14px' }}>No departments added yet.</p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {departments.map((dept) => (
                  <div
                    key={dept.id}
                    style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', border: '1px solid #eee', borderRadius: '6px', backgroundColor: '#f8f9fa' }}
                  >
                    <div>
                      <div style={{ fontWeight: 'bold', color: '#333' }}>{dept.name}</div>
                      <div style={{ fontSize: '12px', color: '#666' }}>
                        {dept._count?.assets ?? 0} asset(s)
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        onClick={() => handleRenameDepartment(dept)}
                        style={{ padding: '4px 10px', backgroundColor: '#ffc107', color: '#333', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Rename
                      </button>
                      {isAdmin && (
                        <button
                          onClick={() => handleDeleteDepartment(dept)}
                          style={{ padding: '4px 10px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}