import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../lib/api';
import { useAuth } from '../context/AuthContext';

type AssetStatus = 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'RETIRED';

interface Asset {
  id: string;
  name: string;
  status: AssetStatus;
  serialNumber?: string | null;
  category: string;
}

const ASSET_STATUSES: AssetStatus[] = [
  'OPERATIONAL',
  'DEGRADED',
  'DOWN',
  'MAINTENANCE',
  'RETIRED',
];

const FILTER_OPTIONS: Array<'ALL' | AssetStatus> = ['ALL', ...ASSET_STATUSES];

export default function Dashboard() {
  const { user, logout } = useAuth();
  const [assets, setAssets] = useState<Asset[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | AssetStatus>('ALL');
  const navigate = useNavigate();

  const canManageAssets = user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';
  const canDeleteAssets = user?.orgRole === 'ADMIN';
  const canViewTeam = user?.orgRole === 'ADMIN' || user?.orgRole === 'FACILITY_MANAGER';

  useEffect(() => {
    const fetchAssets = async () => {
      try {
        const response = await api.get('/assets');
        setAssets(response.data);
      } catch (err: any) {
        if (err.response?.status === 401) {
          logout();
          navigate('/login');
        } else {
          setError('Failed to load assets.');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchAssets();
  }, [logout, navigate]);

  const handleDelete = async (assetId: string) => {
    if (!window.confirm('Are you sure you want to delete this equipment?')) return;

    try {
      await api.delete(`/assets/${assetId}`);
      setAssets((prev) => prev.filter((asset) => asset.id !== assetId));
    } catch (err: any) {
      alert(err.response?.data?.message || 'Failed to delete asset. Please try again.');
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  // KPI calculations matching schema.prisma AssetStatus enum
  const totalCount = assets.length;
  const operationalCount = assets.filter((a) => a.status === 'OPERATIONAL').length;
  const degradedCount = assets.filter((a) => a.status === 'DEGRADED').length;
  const downCount = assets.filter((a) => a.status === 'DOWN').length;
  const maintenanceCount = assets.filter((a) => a.status === 'MAINTENANCE').length;
  const retiredCount = assets.filter((a) => a.status === 'RETIRED').length;

  // Combined search + status filter (null-safe on optional serialNumber)
  const filteredAssets = assets.filter((asset) => {
    const matchesStatus = statusFilter === 'ALL' || asset.status === statusFilter;
    const query = searchQuery.trim().toLowerCase();
    const matchesSearch =
      !query ||
      asset.name.toLowerCase().includes(query) ||
      (asset.serialNumber?.toLowerCase().includes(query) ?? false) ||
      (asset.category?.toLowerCase().includes(query) ?? false);

    return matchesStatus && matchesSearch;
  });

  const getStatusBadgeStyle = (status: string) => {
    switch (status) {
      case 'OPERATIONAL':
        return { backgroundColor: '#d4edda', color: '#155724' };
      case 'DEGRADED':
        return { backgroundColor: '#ffe5d0', color: '#8a3c00' };
      case 'DOWN':
        return { backgroundColor: '#f8d7da', color: '#721c24' };
      case 'MAINTENANCE':
        return { backgroundColor: '#fff3cd', color: '#856404' };
      case 'RETIRED':
      default:
        return { backgroundColor: '#e2e3e5', color: '#383d41' };
    }
  };

  return (
    <div style={{ padding: '40px', fontFamily: 'sans-serif', maxWidth: '1200px', margin: '0 auto' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '24px' }}>
        <div>
          <h2 style={{ margin: '0 0 4px 0' }}>{user?.organizationName || 'FixTrace'} — Assets Dashboard</h2>
          {user && (
            <div style={{ fontSize: '13px', color: '#555' }}>
              Signed in as <strong>{user.firstName} {user.lastName}</strong>{' '}
              <span style={{ padding: '2px 8px', borderRadius: '4px', backgroundColor: '#e9ecef', fontWeight: 'bold', fontSize: '11px' }}>
                {user.orgRole}
              </span>
            </div>
          )}
        </div>

        <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          {canViewTeam && (
            <button
              onClick={() => navigate('/team')}
              style={{ padding: '8px 16px', backgroundColor: '#343a40', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
            >
              Team
            </button>
          )}
          {canManageAssets && (
            <button
              onClick={() => navigate('/add-asset')}
              style={{ padding: '8px 16px', backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
            >
              + Add Equipment
            </button>
          )}
          <button
            onClick={handleLogout}
            style={{ padding: '8px 16px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Logout
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '16px', marginBottom: '24px' }}>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ddd', backgroundColor: '#f8f9fa' }}>
          <div style={{ fontSize: '13px', color: '#666' }}>Total Equipment</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#333' }}>{totalCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #c3e6cb', backgroundColor: '#d4edda' }}>
          <div style={{ fontSize: '13px', color: '#155724' }}>Operational</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#155724' }}>{operationalCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffd4ad', backgroundColor: '#ffe5d0' }}>
          <div style={{ fontSize: '13px', color: '#8a3c00' }}>Degraded</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#8a3c00' }}>{degradedCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #f5c6cb', backgroundColor: '#f8d7da' }}>
          <div style={{ fontSize: '13px', color: '#721c24' }}>Down</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#721c24' }}>{downCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #ffeeba', backgroundColor: '#fff3cd' }}>
          <div style={{ fontSize: '13px', color: '#856404' }}>In Maintenance</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#856404' }}>{maintenanceCount}</div>
        </div>
        <div style={{ padding: '16px', borderRadius: '8px', border: '1px solid #d6d8db', backgroundColor: '#e2e3e5' }}>
          <div style={{ fontSize: '13px', color: '#383d41' }}>Retired</div>
          <div style={{ fontSize: '28px', fontWeight: 'bold', color: '#383d41' }}>{retiredCount}</div>
        </div>
      </div>

      {/* Search & Status Filter Bar */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center', marginBottom: '24px' }}>
        <input
          type="text"
          placeholder="Search by name, serial number, or category..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{ flex: '1 1 280px', padding: '10px 12px', border: '1px solid #ccc', borderRadius: '4px', fontSize: '14px' }}
        />

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          {FILTER_OPTIONS.map((status) => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              style={{
                padding: '8px 14px',
                borderRadius: '4px',
                border: '1px solid #ccc',
                cursor: 'pointer',
                fontSize: '13px',
                fontWeight: 'bold',
                backgroundColor: statusFilter === status ? '#0056b3' : '#fff',
                color: statusFilter === status ? '#fff' : '#333',
              }}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {error && <p style={{ color: 'red' }}>{error}</p>}
      {loading && <p>Loading your equipment...</p>}

      {/* Asset Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '20px' }}>
        {!loading && filteredAssets.length === 0 ? (
          <p style={{ color: '#666' }}>
            {assets.length === 0
              ? 'No assets found for your organization.'
              : 'No assets match your current search or filter.'}
          </p>
        ) : (
          filteredAssets.map((asset) => {
            const badgeStyle = getStatusBadgeStyle(asset.status);
            return (
              <div
                key={asset.id}
                style={{ border: '1px solid #ddd', padding: '20px', borderRadius: '8px', boxShadow: '0 2px 4px rgba(0,0,0,0.1)', display: 'flex', flexDirection: 'column' }}
              >
                <h3 style={{ margin: '0 0 8px 0', color: '#333' }}>{asset.name}</h3>
                <p style={{ margin: '0 0 4px 0', fontSize: '14px', color: '#666' }}>
                  <strong>SN:</strong> {asset.serialNumber || 'N/A'}
                </p>
                {asset.category && (
                  <p style={{ margin: '0 0 15px 0', fontSize: '13px', color: '#888' }}>
                    <strong>Category:</strong> {asset.category}
                  </p>
                )}

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 'auto' }}>
                  <span
                    style={{
                      padding: '4px 8px',
                      borderRadius: '4px',
                      fontSize: '12px',
                      fontWeight: 'bold',
                      ...badgeStyle,
                    }}
                  >
                    {asset.status}
                  </span>

                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button
                      onClick={() => navigate(`/assets/${asset.id}`, { state: { asset } })}
                      style={{ padding: '6px 12px', backgroundColor: '#17a2b8', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                    >
                      Logs
                    </button>
                    {canManageAssets && (
                      <button
                        onClick={() => navigate('/edit-asset', { state: { asset } })}
                        style={{ padding: '6px 12px', backgroundColor: '#ffc107', color: '#333', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Edit
                      </button>
                    )}
                    {canDeleteAssets && (
                      <button
                        onClick={() => handleDelete(asset.id)}
                        style={{ padding: '6px 12px', backgroundColor: '#dc3545', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontSize: '12px' }}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}