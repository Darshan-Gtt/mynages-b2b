// B2B data model. Shapes follow PRD v2.1 Appendix A (Common Core + A.3 B2B), simplified for a browser demo.

export type ID = string;

export type RoleId = 'owner' | 'admin' | 'finance' | 'editor' | 'auditor' | 'viewer' | 'employee';
export type Action = 'view' | 'create' | 'edit' | 'delete' | 'approve';
export type ModuleId =
  | 'dashboard' | 'assets' | 'documents' | 'renewals' | 'tasks' | 'contacts' | 'organisation' | 'custody'
  | 'requests' | 'maintenance' | 'warranties' | 'insurance' | 'labels' | 'compliance' | 'finance'
  | 'vendors' | 'reports' | 'settings' | 'audit';

export interface Role {
  id: RoleId;
  name: string;
  description: string;
  perms: Partial<Record<ModuleId, Action[]>>;
}

export type ScopeType = 'all' | 'branch' | 'department';

export interface User {
  id: ID;
  name: string;
  email: string;
  mobile: string;
  designation: string;
  employeeCode: string;
  role: RoleId;
  scopeType: ScopeType;
  scopeId?: ID;
  branchId?: ID;
  departmentId?: ID;
  status: 'active' | 'invited' | 'inactive';
  lastActiveAt?: string;
  createdAt: string;
}

export type BranchType = 'head_office' | 'office' | 'plant' | 'warehouse' | 'store' | 'lab' | 'hospital';

export interface Branch {
  id: ID;
  code: string;
  name: string;
  type: BranchType;
  address: string;
  city: string;
  state: string;
  pin: string;
  gstin?: string;
  phone?: string;
  managerId?: ID;
  isActive: boolean;
}

export interface Location {
  id: ID;
  branchId: ID;
  name: string;
  kind: 'building' | 'floor' | 'room' | 'area' | 'store';
  isActive: boolean;
}

export interface Department {
  id: ID;
  branchId: ID;
  code: string;
  name: string;
  headId?: ID;
  costCentreId?: ID;
  isActive: boolean;
}

export interface CostCentre {
  id: ID;
  code: string;
  name: string;
  isActive: boolean;
}

export interface ClientOrg {
  id: ID;
  name: string;
  contactName: string;
  email: string;
  phone: string;
  city: string;
  notes?: string;
}

// ---------- Classification ----------
export type FieldType = 'text' | 'number' | 'currency' | 'date' | 'select' | 'multiselect' | 'boolean' | 'textarea';

export interface FieldDef {
  id: ID;
  key: string;
  label: string;
  type: FieldType;
  required: boolean;
  options?: string[];
  unit?: string;
  section: string;
  helpText?: string;
  showInList?: boolean;
  searchable?: boolean;
}

export interface Category {
  id: ID;
  name: string;
  icon: string;
  codePrefix: string;
  sortOrder: number;
}

export interface Subcategory {
  id: ID;
  categoryId: ID;
  name: string;
  icon?: string;
  fields: FieldDef[];
  requiresCalibration: boolean;
  calibrationMonths?: number;
  usefulLifeYears: number;
  booksMethod: 'slm' | 'wdv';
  booksRate: number; // % per year (used for WDV; SLM derives from life)
  itBlockId: ID;
}

export interface ItBlock {
  id: ID;
  code: string;
  description: string;
  rate: number;
}

export interface ItemMaster {
  id: ID;
  itemCode: string;
  name: string;
  categoryId: ID;
  subcategoryId: ID;
  make: string;
  model: string;
  unit: string;
  usefulLifeYears: number;
  requiresCalibration: boolean;
  isActive: boolean;
}

export interface StatusDef {
  id: ID;
  name: string;
  tone: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
  reasons: string[];
  needsApproval: boolean;
  isSystem?: boolean;
}

// ---------- Assets ----------
export interface CostComponent {
  component: 'base' | 'non_recoverable_tax' | 'freight' | 'installation' | 'customs' | 'other';
  amount: number;
}

export interface Asset {
  id: ID;
  code: string;
  name: string;
  categoryId: ID;
  subcategoryId: ID;
  itemId?: ID;
  statusId: ID;
  branchId: ID;
  locationId?: ID;
  departmentId?: ID;
  costCentreId?: ID;
  custodianId?: ID;
  serialNo?: string;
  purchaseDate?: string;
  putToUseDate?: string;
  purchaseCost: number;
  costBreakup?: CostComponent[];
  vendorId?: ID;
  invoiceNo?: string;
  poNo?: string;
  /** Goods receipt note number (hospital stores). */
  grnNo?: string;
  /** Healthcare: life-support or not, and how critical the device is. */
  assetClass?: AssetClass;
  criticality?: Criticality;
  manufactureDate?: string;
  salvagePercent: number;
  fields: Record<string, string | number | boolean | string[]>;
  tags: string[];
  notes?: string;
  parentId?: ID;
  /** Up to 5 photos (resized data URLs). */
  photos?: string[];
  clientOrgId?: ID;
  archived: boolean;
  photoColor?: string;
  createdBy: ID;
  createdAt: string;
  updatedBy?: ID;
  updatedAt?: string;
}

export type DepConvention = 'monthly' | 'daily';
export type AssetClass = 'life_support' | 'non_life_support';
export type Criticality = 'mission_critical' | 'critical' | 'non_critical';

export interface AssetEvent {
  id: ID;
  assetId: ID;
  at: string;
  by: ID;
  type:
    | 'created' | 'updated' | 'status' | 'transfer' | 'custody' | 'document' | 'coverage' | 'obligation' | 'task'
    | 'service' | 'calibration' | 'expense' | 'contact' | 'scan' | 'request' | 'addition' | 'checkout' | 'archive';
  text: string;
  reason?: string;
}

// ---------- Coverage ----------
/** cmc = comprehensive maintenance contract (parts + labour), common for medical equipment. */
export type CoverageType = 'warranty' | 'extended_warranty' | 'amc' | 'cmc' | 'insurance';

export interface Coverage {
  id: ID;
  assetId: ID;
  type: CoverageType;
  policyType?: string; // insurance: fire, machinery breakdown, motor, electronic equipment
  vendorId?: ID;
  number: string;
  startDate: string;
  endDate: string;
  cost?: number;
  sumInsured?: number;
  visitsPerYear?: number;
  notes?: string;
  /** Agent / service engineer to call for this policy or contract. */
  contactId?: ID;
  supersededById?: ID;
  createdAt: string;
  createdBy: ID;
}

// ---------- Obligations & reminders ----------
export type ObligationType =
  | 'insurance_premium' | 'warranty_expiry' | 'amc_renewal' | 'subscription_renewal' | 'tax' | 'puc'
  | 'registration' | 'licence' | 'bill' | 'custom';
export type Recurrence = 'none' | 'monthly' | 'quarterly' | 'half_yearly' | 'yearly' | 'custom';

export interface Obligation {
  id: ID;
  title: string;
  type: ObligationType;
  assetId?: ID;
  branchId?: ID;
  amount?: number;
  dueDate: string;
  dueTime?: string;
  /** Name given when the type is "custom" (e.g. "Pest control"). */
  customType?: string;
  recurrence: Recurrence;
  /** For recurrence "custom": the next dates the user picked, as YYYY-MM-DDTHH:mm. */
  customDates?: string[];
  autoRenew: boolean;
  reminders: ID[]; // reminder preset ids
  notifyIds: ID[];
  contactId?: ID;
  coverageId?: ID;
  /** Expiry reminder created for a document. */
  docId?: ID;
  complianceId?: ID;
  status: 'open' | 'completed' | 'cancelled';
  completedAt?: string;
  completedBy?: ID;
  snoozedUntil?: string;
  createdAt: string;
  createdBy: ID;
}

export interface ReminderPreset {
  id: ID;
  label: string;
  minutesBefore: number;
  /** "N days before, at HH:mm" presets; without it whole-day presets fire at 9 AM. */
  atTime?: string;
  isDefault?: boolean;
}

export interface Task {
  id: ID;
  title: string;
  description?: string;
  assetId?: ID;
  assigneeId?: ID;
  dueDate: string;
  dueTime?: string;
  priority: 'low' | 'medium' | 'high';
  status: 'pending' | 'in_progress' | 'done' | 'cancelled';
  recurrence: Recurrence;
  customDates?: string[];
  reminders: ID[];
  completedAt?: string;
  completedBy?: ID;
  createdAt: string;
  createdBy: ID;
}

// ---------- Documents ----------
export type DocOwnerType = 'asset' | 'vendor' | 'branch' | 'compliance' | 'user';

export interface DocVersion {
  version: number;
  fileName: string;
  size: number;
  uploadedAt: string;
  uploadedBy: ID;
}

export interface Doc {
  id: ID;
  title: string;
  category: string;
  ownerType: DocOwnerType;
  ownerId: ID;
  number?: string;
  issuer?: string;
  issueDate?: string;
  expiryDate?: string;
  tags: string[];
  notes?: string;
  versions: DocVersion[];
  starred?: boolean;
  createdAt: string;
  createdBy: ID;
}

export interface ShareLink {
  id: ID;
  docId: ID;
  token: string;
  sharedWith: string;
  allowDownload: boolean;
  expiresAt: string;
  createdAt: string;
  createdBy: ID;
  revoked: boolean;
}

// ---------- Contacts & vendors ----------
export interface Vendor {
  id: ID;
  name: string;
  type: 'supplier' | 'service_provider' | 'amc_provider' | 'cmc_provider' | 'maintenance_vendor' | 'calibration_agency' | 'insurer' | 'dealer' | 'other';
  gstin?: string;
  phone: string;
  email: string;
  city: string;
  address?: string;
  rating?: number;
  isActive: boolean;
}

export interface Contact {
  id: ID;
  name: string;
  vendorId?: ID;
  type: 'service_engineer' | 'sales' | 'insurance_agent' | 'account_manager' | 'technician' | 'other';
  phone: string;
  email?: string;
  notes?: string;
}

export interface AssetContact {
  id: ID;
  assetId: ID;
  contactId: ID;
  purpose: string;
}

// ---------- Custody ----------
export interface Checkout {
  id: ID;
  assetId: ID;
  userId: ID;
  outAt: string;
  expectedReturn: string;
  inAt?: string;
  condition?: 'good' | 'damaged' | 'missing_parts';
  notes?: string;
  status: 'out' | 'returned';
}

export interface Transfer {
  id: ID;
  no: string;
  assetId: ID;
  fromBranchId?: ID;
  toBranchId?: ID;
  fromLocationId?: ID;
  toLocationId?: ID;
  fromDepartmentId?: ID;
  toDepartmentId?: ID;
  fromCustodianId?: ID;
  toCustodianId?: ID;
  scope: 'intra_unit' | 'inter_unit';
  source: 'manual' | 'asset_edit' | 'audit' | 'scan' | 'assignment';
  date: string;
  reason?: string;
  requestId?: ID;
  status: 'pending' | 'completed' | 'rejected';
  createdAt: string;
  createdBy: ID;
}

export interface Acknowledgement {
  id: ID;
  assetId: ID;
  userId: ID;
  status: 'pending' | 'accepted' | 'rejected';
  respondedAt?: string;
  remarks?: string;
  createdAt: string;
}

// ---------- Requests & approvals ----------
export type RequestType = 'asset_request' | 'repair' | 'transfer' | 'disposal' | 'status_change' | 'addition' | 'return';

export interface WorkflowLevel {
  level: number;
  approverType: 'role' | 'member' | 'branch_manager' | 'department_head';
  approverId?: string; // RoleId or user id
}

export interface Workflow {
  id: ID;
  name: string;
  requestType: RequestType;
  minValue?: number;
  maxValue?: number;
  levels: WorkflowLevel[];
  priority: number;
  isActive: boolean;
}

export interface ApprovalAction {
  level: number;
  approverId: ID;
  action: 'approved' | 'rejected' | 'submitted' | 'cancelled';
  comments?: string;
  at: string;
}

export interface Request {
  id: ID;
  no: string;
  type: RequestType;
  title: string;
  requestedBy: ID;
  assetId?: ID;
  categoryId?: ID;
  quantity?: number;
  estimatedValue?: number;
  justification: string;
  neededBy?: string;
  workflowId?: ID;
  currentLevel: number;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  payload?: Record<string, string>;
  actions: ApprovalAction[];
  createdAt: string;
}

// ---------- Maintenance ----------
export interface MaintenanceSchedule {
  id: ID;
  assetId: ID;
  title: string;
  kind: 'preventive' | 'inspection' | 'lubrication' | 'cleaning';
  basis: 'date' | 'meter';
  intervalDays?: number;
  meterInterval?: number;
  meterUnit?: string;
  nextDue: string;
  vendorId?: ID;
  assigneeId?: ID;
  isActive: boolean;
}

export interface ServiceLog {
  id: ID;
  assetId: ID;
  date: string;
  type: 'preventive' | 'breakdown' | 'inspection' | 'installation';
  vendorId?: ID;
  performedBy?: string;
  workDone: string;
  cost: number;
  downtimeHours?: number;
  reading?: string;
  scheduleId?: ID;
  createdBy: ID;
}

export interface CalibrationRecord {
  id: ID;
  assetId: ID;
  calibratedOn: string;
  nextDue: string;
  agencyId?: ID;
  performedBy: 'internal' | 'external';
  certificateNo: string;
  standardRef?: string;
  result: 'pass' | 'fail' | 'adjusted';
  remarks?: string;
  createdBy: ID;
}

// ---------- Finance ----------
export interface Expense {
  id: ID;
  assetId: ID;
  date: string;
  type: 'repair' | 'service' | 'spares' | 'fuel' | 'insurance' | 'amc' | 'calibration' | 'registration' | 'other';
  amount: number;
  vendorId?: ID;
  reference?: string;
  notes?: string;
  createdBy: ID;
}

export interface Addition {
  id: ID;
  no: string;
  assetId: ID;
  date: string;
  putToUseDate: string;
  description: string;
  vendorId?: ID;
  invoiceNo?: string;
  amount: number;
  status: 'draft' | 'capitalised' | 'reversed';
  createdBy: ID;
}

export interface Period {
  id: ID;
  fy: string;
  no: number; // 1 = April
  start: string;
  end: string;
  status: 'open' | 'closed' | 'locked';
  lockedAt?: string;
  lockedBy?: ID;
}

export interface LedgerEntry {
  id: ID;
  no: string;
  assetId: ID;
  book: 'books' | 'income_tax';
  type: 'acquisition' | 'addition' | 'depreciation' | 'transfer_out' | 'transfer_in' | 'disposal' | 'reversal';
  date: string;
  gross: number;
  depreciation: number;
  branchId: ID;
  costCentreId?: ID;
  isBackdated: boolean;
  createdAt: string;
}

export interface DepRun {
  id: ID;
  book: 'books' | 'income_tax';
  periodId: ID;
  status: 'posted' | 'reversed';
  total: number;
  lines: { assetId: ID; opening: number; charge: number; closing: number }[];
  postings: { costCentreId: ID; amount: number; accountsAmount?: number; voucher?: string }[];
  postedAt: string;
  postedBy: ID;
}

// ---------- Labels & audit ----------
export interface Scan {
  id: ID;
  assetId: ID;
  at: string;
  by: ID;
  branchId?: ID;
  locationId?: ID;
  sessionId?: ID;
  source: 'scan' | 'manual';
}

export interface AuditItem {
  assetId: ID;
  expectedLocationId?: ID;
  foundLocationId?: ID;
  result?: 'found' | 'missing' | 'moved' | 'unexpected';
  scannedAt?: string;
  scannedBy?: ID;
  resolution?: string;
  resolvedAt?: string;
}

export interface AuditSession {
  id: ID;
  name: string;
  branchId: ID;
  locationIds: ID[];
  categoryIds: ID[];
  auditorIds: ID[];
  startDate: string;
  endDate: string;
  status: 'planned' | 'in_progress' | 'completed';
  items: AuditItem[];
  createdBy: ID;
}

export interface ComplianceItem {
  id: ID;
  licenceType: string;
  authority: string;
  number: string;
  branchId: ID;
  assetId?: ID;
  issueDate: string;
  expiryDate: string;
  renewalCycle: 'yearly' | '2_years' | '3_years' | '5_years';
  ownerId?: ID;
  notes?: string;
}

// ---------- Platform ----------
export interface Notification {
  id: ID;
  userId: ID | 'all';
  text: string;
  link?: string;
  at: string;
  read: boolean;
  kind: 'reminder' | 'approval' | 'assignment' | 'acknowledgement' | 'system';
}

export interface AuditLog {
  id: ID;
  at: string;
  userId: ID;
  action: string;
  entity: string;
  entityId?: ID;
  detail: string;
}

export interface BrandTokens {
  displayName: string;
  logo?: string; // data URL
  logoDark?: string;
  icon?: string;
  primary: string;
  secondary: string;
  accent: string;
  mode: 'light' | 'dark' | 'auto';
  font: string;
  radius: 'rounded' | 'sharp';
  loginWelcome: string;
  pdfFooter: string;
  emailFooter: string;
}

export interface BrandVersion {
  version: number;
  tokens: BrandTokens;
  publishedAt: string;
  publishedBy: ID;
}

export interface Settings {
  /** Reminder types this company created with "Custom", offered again next time. */
  reminderTypes?: string[];
  /** Document categories this company added on top of the standard list. */
  docCategories?: string[];
  /** Books depreciation: a started month counts in full ("monthly") or pro-rata by days ("daily", Schedule II). */
  depConvention?: DepConvention;
  /** Asset ID format. "category" = IT-0001; "org_branch_category" = SHMYSME0001 (org + branch + category + number). */
  assetCode?: { pattern: 'category' | 'org_branch_category'; orgCode?: string };
  company: {
    name: string;
    slug: string;
    industry: string;
    gstin?: string;
    city: string;
  };
  regional: {
    language: string;
    currency: string;
    timeZone: string;
    dateFormat: string;
    fyStartMonth: number;
  };
  security: { mfaRequired: boolean; sessionTimeoutMins: number };
  modules: Record<string, boolean>;
  notificationPrefs: Record<string, { inApp: boolean; email: boolean }>;
  brandingDraft: BrandTokens;
  brandingPublished: BrandVersion;
  brandingHistory: BrandVersion[];
  plan: {
    name: string;
    contractNo: string;
    validTill: string;
    limits: { users: number; branches: number; assets: number; storageGb: number };
  };
  onboardingCompleted: boolean;
  statusChangeApproval: boolean;
  backdateThresholdDays: number;
}

export interface Feedback {
  id: ID;
  type: 'feedback' | 'bug' | 'question' | 'billing';
  subject: string;
  description: string;
  at: string;
  by: ID;
  status: 'open' | 'closed';
}

export interface Db {
  version: number;
  settings: Settings;
  roles: Role[];
  users: User[];
  branches: Branch[];
  locations: Location[];
  departments: Department[];
  costCentres: CostCentre[];
  clientOrgs: ClientOrg[];
  categories: Category[];
  subcategories: Subcategory[];
  itBlocks: ItBlock[];
  items: ItemMaster[];
  statuses: StatusDef[];
  assets: Asset[];
  events: AssetEvent[];
  coverages: Coverage[];
  obligations: Obligation[];
  reminderPresets: ReminderPreset[];
  tasks: Task[];
  docs: Doc[];
  shareLinks: ShareLink[];
  vendors: Vendor[];
  contacts: Contact[];
  assetContacts: AssetContact[];
  checkouts: Checkout[];
  transfers: Transfer[];
  acks: Acknowledgement[];
  workflows: Workflow[];
  requests: Request[];
  schedules: MaintenanceSchedule[];
  serviceLogs: ServiceLog[];
  calibrations: CalibrationRecord[];
  expenses: Expense[];
  additions: Addition[];
  periods: Period[];
  ledger: LedgerEntry[];
  depRuns: DepRun[];
  scans: Scan[];
  auditSessions: AuditSession[];
  compliance: ComplianceItem[];
  notifications: Notification[];
  auditLogs: AuditLog[];
  feedback: Feedback[];
  counters: Record<string, number>;
}
