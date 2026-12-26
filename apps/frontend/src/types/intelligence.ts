import type { AssetStatus, NamedEntity } from './asset';
import type { WorkOrderPriority, WorkOrderStatus } from './workOrder';

export interface AssetHealth {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D' | 'F';
  factors: string[];
}

export interface WarrantyStatus {
  state: 'ACTIVE' | 'EXPIRING_SOON' | 'EXPIRED' | 'UNKNOWN';
  daysRemaining: number | null;
}

export interface RecurringFailureFlag {
  assetId: string;
  assetName: string;
  category: string;
  assetStatus: AssetStatus;
  locationName: string | null;
  departmentName: string | null;
  faultCount: number;
  windowDays: number;
  severity: 'WARNING' | 'CRITICAL';
  topFaultCategories: Array<{ category: string; count: number }>;
  lastReportedAt: string;
  suggestedIntervalDays: number;
}

export interface PreventivePlan {
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  recommendedIntervalDays: number;
  summary: string;
  recommendations: string[];
  source: 'llm' | 'heuristic';
}

export interface PassportWorkOrder {
  id: string;
  title: string;
  status: WorkOrderStatus;
  priority: WorkOrderPriority;
  faultCategory: string | null;
  resolutionNotes: string | null;
  createdAt: string;
  resolvedAt: string | null;
  reporter: { id: string; firstName: string; lastName: string } | null;
  assignedTechnician: { id: string; firstName: string; lastName: string } | null;
}

export interface PassportHistoryEvent {
  id: string;
  eventType: string;
  description: string;
  timestamp: string;
}

export interface DigitalAssetPassport {
  asset: {
    id: string;
    qrCodeId: string;
    name: string;
    category: string;
    manufacturer: string | null;
    modelNumber: string | null;
    serialNumber: string | null;
    purchaseDate: string | null;
    warrantyExpiry: string | null;
    status: AssetStatus;
    createdAt: string;
    organizationName: string;
    location: NamedEntity | null;
    department: NamedEntity | null;
  };
  warranty: WarrantyStatus;
  health: AssetHealth;
  reliability: {
    totalDowntimeHours: number;
    mttrHours: number | null;
    mtbfHours: number | null;
    totalWorkOrders: number;
  };
  recurringFailure: RecurringFailureFlag | null;
  preventivePlan: PreventivePlan;
  history: PassportHistoryEvent[];
  workOrders: PassportWorkOrder[];
}

export interface TechnicianRecommendation {
  userId: string;
  name: string;
  email: string | null;
  role: string;
  score: number;
  activeJobs: number;
  overdueActiveJobs: number;
  sameAssetResolved: number;
  sameCategoryResolved: number;
  avgResolutionHours: number | null;
  reasons: string[];
}

export interface WorkOrderBriefing {
  summary: string;
  keyFindings: string[];
  recommendedNextStep: string;
  source: 'llm' | 'heuristic';
}

export function getHealthGradeStyle(grade: AssetHealth['grade']) {
  switch (grade) {
    case 'A':
      return { backgroundColor: '#d4edda', color: '#155724', border: '#c3e6cb' };
    case 'B':
      return { backgroundColor: '#d1ecf1', color: '#0c5460', border: '#bee5eb' };
    case 'C':
      return { backgroundColor: '#fff3cd', color: '#856404', border: '#ffeeba' };
    case 'D':
      return { backgroundColor: '#ffe5d0', color: '#8a3c00', border: '#fdba74' };
    case 'F':
    default:
      return { backgroundColor: '#f8d7da', color: '#721c24', border: '#f5c6cb' };
  }
}

export function getRiskBadgeStyle(risk: PreventivePlan['riskLevel']) {
  switch (risk) {
    case 'HIGH':
      return { backgroundColor: '#dc3545', color: '#ffffff' };
    case 'MEDIUM':
      return { backgroundColor: '#fd7e14', color: '#ffffff' };
    case 'LOW':
    default:
      return { backgroundColor: '#198754', color: '#ffffff' };
  }
}