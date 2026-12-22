export type AssetStatus = 'OPERATIONAL' | 'DEGRADED' | 'DOWN' | 'MAINTENANCE' | 'RETIRED';

export type AssetEventType =
  | 'REGISTRATION'
  | 'REPAIR'
  | 'INSPECTION'
  | 'RELOCATION'
  | 'STATUS_CHANGE'
  | 'RETIREMENT';

export interface NamedEntity {
  id: string;
  name: string;
}

export interface InfrastructureItem extends NamedEntity {
  _count?: {
    assets: number;
  };
}

export interface AssetHistoryEvent {
  id: string;
  assetId: string;
  eventType: AssetEventType;
  description: string;
  timestamp: string;
}

export interface Asset {
  id: string;
  organizationId: string;
  qrCodeId: string;
  name: string;
  category: string;
  status: AssetStatus;
  serialNumber?: string | null;
  manufacturer?: string | null;
  modelNumber?: string | null;
  purchaseDate?: string | null;
  warrantyExpiry?: string | null;
  locationId?: string | null;
  departmentId?: string | null;
  location?: NamedEntity | null;
  department?: NamedEntity | null;
  history?: AssetHistoryEvent[];
  createdAt?: string;
  updatedAt?: string;
}

export const ASSET_STATUS_OPTIONS: ReadonlyArray<{ value: AssetStatus; label: string }> = [
  { value: 'OPERATIONAL', label: 'Operational' },
  { value: 'DEGRADED', label: 'Degraded' },
  { value: 'DOWN', label: 'Down' },
  { value: 'MAINTENANCE', label: 'Maintenance' },
  { value: 'RETIRED', label: 'Retired' },
];