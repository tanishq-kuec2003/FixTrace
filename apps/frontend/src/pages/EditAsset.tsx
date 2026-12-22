import { useState, useEffect } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import api from '../lib/api';
import { ASSET_STATUS_OPTIONS } from '../types/asset';
import type { Asset, AssetStatus, InfrastructureItem } from '../types/asset';

function toDateInputValue(isoDate?: string | null): string {
  if (!isoDate) return '';
  return isoDate.slice(0, 10);
}

export default function EditAsset() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState<AssetStatus>('OPERATIONAL');
  const [serialNumber, setSerialNumber] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [modelNumber, setModelNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState('');
  const [warrantyExpiry, setWarrantyExpiry] = useState('');
  const [locationId, setLocationId] = useState('');
  const [departmentId, setDepartmentId] = useState('');

  const [locations, setLocations] = useState<InfrastructureItem[]>([]);
  const [departments, setDepartments] = useState<InfrastructureItem[]>([]);
  const [loadingPage, setLoadingPage] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) {
      navigate('/dashboard');
      return;
    }

    let cancelled = false;

    const loadData = async () => {
      try {
        const [assetRes, locRes, deptRes] = await Promise.all([
          api.get<Asset>(`/assets/${id}`),
          api.get<InfrastructureItem[]>('/locations'),
          api.get<InfrastructureItem[]>('/departments'),
        ]);

        if (cancelled) return;

        const asset = assetRes.data;
        setName(asset.name || '');
        setCategory(asset.category || '');
        setStatus(asset.status || 'OPERATIONAL');
        setSerialNumber(asset.serialNumber || '');
        setManufacturer(asset.manufacturer || '');
        setModelNumber(asset.modelNumber || '');
        setPurchaseDate(toDateInputValue(asset.purchaseDate));
        setWarrantyExpiry(toDateInputValue(asset.warrantyExpiry));
        setLocationId(asset.locationId || '');
        setDepartmentId(asset.departmentId || '');

        setLocations(locRes.data);
        setDepartments(deptRes.data);
      } catch (err: any) {
        if (!cancelled) {
          setError(err.response?.data?.message || 'Failed to load asset details.');
        }
      } finally {
        if (!cancelled) setLoadingPage(false);
      }
    };

    loadData();

    return () => {
      cancelled = true;
    };
  }, [id, navigate]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!id) return;

    setError('');
    setSaving(true);

    const trimmedName = name.trim();
    const trimmedCategory = category.trim();

    if (!trimmedName || !trimmedCategory) {
      setError('Asset name and category are required.');
      setSaving(false);
      return;
    }

    try {
      await api.put(`/assets/${id}`, {
        name: trimmedName,
        category: trimmedCategory,
        status,
        serialNumber: serialNumber.trim() || null,
        manufacturer: manufacturer.trim() || null,
        modelNumber: modelNumber.trim() || null,
        purchaseDate: purchaseDate || null,
        warrantyExpiry: warrantyExpiry || null,
        locationId: locationId || null,
        departmentId: departmentId || null,
      });
      navigate(`/assets/${id}`);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Failed to update asset.');
      setSaving(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '10px',
    border: '1px solid #ccc',
    borderRadius: '4px',
    boxSizing: 'border-box' as const,
  };

  if (loadingPage) {
    return (
      <div style={{ maxWidth: '640px', margin: '40px auto', padding: '30px', fontFamily: 'sans-serif' }}>
        Loading equipment details...
      </div>
    );
  }

  return (
    <div style={{ maxWidth: '640px', margin: '40px auto', padding: '30px', border: '1px solid #ddd', borderRadius: '8px', fontFamily: 'sans-serif' }}>
      <h2 style={{ marginTop: 0 }}>Edit Equipment</h2>
      {error && <div style={{ color: '#dc3545', marginBottom: '15px' }}>{error}</div>}

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '15px' }}>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Asset Name *</label>
            <input type="text" value={name} onChange={(e) => setName(e.target.value)} required style={inputStyle} />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Category *</label>
            <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} required style={inputStyle} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Serial Number</label>
            <input type="text" value={serialNumber} onChange={(e) => setSerialNumber(e.target.value)} style={inputStyle} />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as AssetStatus)} style={inputStyle}>
              {ASSET_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Manufacturer</label>
            <input type="text" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} style={inputStyle} />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Model Number</label>
            <input type="text" value={modelNumber} onChange={(e) => setModelNumber(e.target.value)} style={inputStyle} />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Location</label>
            <select value={locationId} onChange={(e) => setLocationId(e.target.value)} style={inputStyle}>
              <option value="">Unassigned</option>
              {locations.map((loc) => (
                <option key={loc.id} value={loc.id}>
                  {loc.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Department</label>
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} style={inputStyle}>
              <option value="">Unassigned</option>
              {departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Purchase Date</label>
            <input type="date" value={purchaseDate} onChange={(e) => setPurchaseDate(e.target.value)} style={inputStyle} />
          </div>

          <div>
            <label style={{ display: 'block', fontWeight: 'bold', marginBottom: '5px' }}>Warranty Expiry</label>
            <input type="date" value={warrantyExpiry} onChange={(e) => setWarrantyExpiry(e.target.value)} style={inputStyle} />
          </div>
        </div>

        <div style={{ display: 'flex', gap: '10px', marginTop: '10px' }}>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            style={{ padding: '12px', flex: 1, backgroundColor: '#6c757d', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer' }}
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            style={{ padding: '12px', flex: 1, backgroundColor: '#0056b3', color: 'white', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 'bold' }}
          >
            {saving ? 'Saving...' : 'Update Asset'}
          </button>
        </div>
      </form>
    </div>
  );
}