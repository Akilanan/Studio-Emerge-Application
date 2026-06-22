/** API response/request types, mirrored from the NestJS API. Engine types come from @detailer/scoring. */
import type { DetailerLevel, MetricKey } from '@detailer/scoring';

export type Role = 'ADMIN' | 'SENIOR' | 'JUNIOR';

export interface AuthUser {
  id: string;
  username: string;
  role: Role;
  displayName: string;
  employeeId: string | null;
}

export interface LoginEvent {
  id: string;
  at: string;
  role: Role;
  email: string | null;
  displayName: string | null;
  ip: string | null;
  verified: boolean;
}

export interface LoginResult {
  token: string;
  user: AuthUser;
}

export interface AppUser {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
  employee?: { id: string; fullName: string; employeeCode: string; detailerLevel: string } | null;
}

export type EmploymentStatus = 'PROBATION' | 'CONFIRMED' | 'NOTICE' | 'EXITED';

export interface Employee {
  id: string;
  fullName: string;
  employeeCode: string;
  detailerLevel: DetailerLevel;
  isActive: boolean;
  joinDate: string | null;
  email?: string | null;
  employmentStatus?: EmploymentStatus;
  reportingManagerId?: string | null;
  reportingManager?: { id: string; displayName: string } | null;
  user?: { id: string; email: string; role: Role } | null;
}

export interface Project {
  id: string;
  name: string;
  code: string;
  client: string | null;
  isActive: boolean;
}

export interface AppraisalLineItem {
  metric: MetricKey;
  displayName: string;
  rawValue: number;
  weightage: number;
  bandPercent: number;
  weightedPercent: number;
}

export interface AppraisalDrawing {
  id: string;
  projectId: string;
  projectName: string;
  shopName: string;
  revision: string | null;
  qcReviewer: string | null;
  drawingDate: string | null;
  estimateMinutes: number;
  detailingMinutes: number;
  computedScore: number;
  maxScore: number;
  rubricVersionLabel: string;
  lineItems: AppraisalLineItem[];
}

export interface AppraisalPeriodSummary {
  periodId: string | null;
  periodIndex: number;
  label: string;
  shopAverage: number | null;
  secondaryPercent: number | null;
  secondaryCount: number | null;
  drawings: AppraisalDrawing[];
}

export interface AppraisalMonth {
  month: string;
  periods: AppraisalPeriodSummary[];
}

export interface AppraisalResponse {
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
    detailerLevel: DetailerLevel;
  };
  year: number;
  rubricVersionLabel: string;
  yearly: {
    total: number;
    max: number;
    shopAverage: number | null;
    secondaryAverage: number | null;
    secondaryMetric: MetricKey | null;
  };
  months: AppraisalMonth[];
}

export interface PeriodListItem {
  id: string;
  periodIndex: number;
  label: string;
  startDate: string;
  endDate: string;
  drawingCount: number;
  shopAverage: number | null;
}

export interface YearlyReportRow {
  employeeId: string;
  fullName: string;
  employeeCode: string;
  detailerLevel: DetailerLevel;
  yearlyTotal: number;
  yearlyMax: number;
  shopAverage: number | null;
  secondaryAverage: number | null;
}

export interface ScorePreviewResult {
  rubricVersionLabel: string;
  level: DetailerLevel;
  total: number;
  maxScore: number;
  lineItems: AppraisalLineItem[];
}

export interface RubricBandView {
  metric: MetricKey;
  displayName: string;
  inputType: 'COUNT' | 'HOURS';
  minValue: number | null;
  maxValue: number | null;
  scorePercent: number | null;
}

export interface RubricWeightView {
  detailerLevel: DetailerLevel;
  metric: MetricKey;
  weightage: number | null;
}

export interface RubricFormulaView {
  detailerLevel: DetailerLevel;
  secondaryMetric: MetricKey | null;
  shopWeight: number | null;
  secondaryWeight: number | null;
}

export interface RubricView {
  id: string;
  versionLabel: string;
  isActive: boolean;
  effectiveFrom: string;
  createdAt: string;
  bands: RubricBandView[];
  weights: RubricWeightView[];
  formulas: RubricFormulaView[];
}

export interface RubricVersionListItem {
  id: string;
  versionLabel: string;
  isActive: boolean;
  effectiveFrom: string;
  createdAt: string;
  evaluationsCount: number;
}

// ---- Leave & Permission (v4: Casual/Sick/Earned 12/12/12) ----
export type LeaveType = 'ANNUAL' | 'SICK' | 'UNPAID' | 'PERMISSION' | 'CASUAL' | 'EARNED';
export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface Holiday {
  id: string;
  date: string;
  name: string;
  year: number;
  weekend: boolean;
  weekday: string;
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  employeeName: string | null;
  type: LeaveType;
  startDate: string;
  endDate: string;
  days: number;
  hours: number;
  dayPart?: 'FULL' | 'FORENOON' | 'AFTERNOON';
  reason: string | null;
  status: LeaveStatus;
  reviewedAt: string | null;
  reviewedBy: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface LeaveBucket {
  entitlement: number;
  used: number;
  pending: number;
  remaining: number;
}

/** Earned Leave additionally tracks this year's prorated base and the carry-forward on top. */
export interface EarnedLeaveBucket extends LeaveBucket {
  base: number;
  carryForward: number;
}

export interface LeaveBalance {
  year: number;
  sick: LeaveBucket;
  earned: EarnedLeaveBucket;
  unpaid: { used: number };
  permission: { hoursPerMonth: number; maxHoursEach: number; hoursUsedThisMonth: number; remainingThisMonth: number };
  /** <1 when entitlement was prorated for a mid-year joiner. */
  prorationFactor: number;
  prorated: boolean;
}

// ---- ASKER team appraisal ----
export type AskerGrade = 'A' | 'B_PERFORMANCE' | 'B_COMMITMENT' | 'C';
export type AskerParameter = 'attitude' | 'skills' | 'knowledge' | 'execution' | 'results';

export interface AskerSubScore {
  parameter: AskerParameter;
  label: string;
  score: number;
}

export interface AskerReview {
  id: string;
  employeeId: string;
  employeeName: string;
  detailerLevel: string;
  managerId: string;
  managerName: string;
  department: string | null;
  periodLabel: string | null;
  reviewDate: string;
  attitude: number;
  skills: number;
  knowledge: number;
  execution: number;
  results: number;
  total: number;
  grade: AskerGrade;
  gradeLabel: string;
  notes: string | null;
  /** Per-parameter feedback ("feedback under each ASKER cell"). */
  feedback: Record<AskerParameter, string | null>;
  subScores: AskerSubScore[];
  createdAt: string;
}

// ---- Feedback & sign-off (4.6) ----
export interface FeedbackEvent {
  action: string;
  by: string | null;
  detail: string | null;
  at: string;
}

export interface FeedbackRecord {
  id: string;
  employeeId: string;
  employeeName: string;
  managerId: string;
  managerName: string;
  date: string;
  topic: string;
  managerNotes: string;
  employeeResponse: string | null;
  managerSignedAt: string | null;
  managerSignedName: string | null;
  employeeSignedAt: string | null;
  employeeSignedName: string | null;
  fullySigned: boolean;
  createdAt: string;
  events: FeedbackEvent[];
}

// ---- Employment & salary events (4.9) ----
export type EmploymentEventType =
  | 'PROBATION_START' | 'PROBATION_END' | 'CONFIRMATION' | 'SALARY_REVISION'
  | 'APPRAISAL' | 'PROMOTION' | 'ROLE_CHANGE' | 'NOTICE' | 'EXIT' | 'OTHER';

export interface EmploymentEvent {
  id: string;
  employeeId: string;
  type: EmploymentEventType;
  effectiveDate: string;
  amount: number | null;
  currency: string | null;
  title: string | null;
  notes: string | null;
  recordedBy: string | null;
  createdAt: string;
}

export interface EmploymentSummary {
  employeeId: string;
  employmentStatus: EmploymentStatus;
  joinDate: string | null;
  currentSalary: { amount: number | null; currency: string | null; since: string } | null;
}

// ---- Project stages + variance (4.3/4.5) ----
export interface Stage {
  id: string;
  projectId: string;
  name: string;
  sequence: number;
  estimatedHours: number;
}

export interface StageVarianceRow {
  stageId: string;
  name: string;
  sequence: number;
  estimatedHours: number;
  actualHours: number;
  variance: number;
  percentConsumed: number | null;
  over: boolean;
}

export interface StageVariance {
  projectId: string;
  projectName: string;
  stages: StageVarianceRow[];
  totals: { estimatedHours: number; actualHours: number; variance: number; percentConsumed: number | null };
}

// ---- Line-item Goals/KRA ----
export interface StageLineItem {
  id: string;
  stageId: string;
  projectId: string;
  floor: string | null;
  name: string;
  sequence: number;
  estimatedHours: number;
}

export type KraGoalStatus = 'ON_TRACK' | 'AT_RISK' | 'DELAYED' | 'NO_GOAL';

export interface KraLineItem {
  id: string;
  floor: string | null;
  name: string;
  sequence: number;
  estimatedHours: number; // the goal
  actualHours: number; // the KRA (linked timesheet hours)
  variance: number;
  percentConsumed: number | null;
  over: boolean;
  status: KraGoalStatus; // on-track / delayed, auto from hours vs goal
}

export interface KraStage {
  stageId: string;
  name: string;
  sequence: number;
  estimatedHours: number;
  lineItemGoalSum: number;
  actualHours: number;
  unattributedHours: number;
  variance: number;
  percentConsumed: number | null;
  over: boolean;
  status: KraGoalStatus;
  lineItems: KraLineItem[];
}

export interface KraReport {
  projectId: string;
  projectName: string;
  stages: KraStage[];
  totals: {
    estimatedHours: number;
    lineItemGoalSum: number;
    actualHours: number;
    unattributedHours: number;
    variance: number;
    percentConsumed: number | null;
  };
}

export interface GenerateLineItemsResult {
  created: number;
  skipped: number;
  drift: { floor: string | null; name: string; existing: number; template: number }[];
  items: StageLineItem[];
}

// ---- Sales pipeline (4.7) ----
export type SalesStage = 'NEW' | 'QUALIFIED' | 'QUOTED' | 'WON' | 'LOST';

export interface SalesOpportunity {
  id: string;
  title: string;
  client: string | null;
  contactName: string | null;
  contactEmail: string | null;
  estimatedValue: number | null;
  currency: string | null;
  stage: SalesStage;
  ownerId: string | null;
  ownerName: string | null;
  expectedCloseDate: string | null;
  wonAt: string | null;
  lostAt: string | null;
  lostReason: string | null;
  notes: string | null;
  reference?: string | null;
  leadName?: string | null;
  projectType?: string | null;
  statusNote?: string | null;
  closedValue?: number | null;
  followUpForMeeting?: string | null;
  meetingDate?: string | null;
  ndpDate?: string | null;
  proposalDate?: string | null;
  objectionDate?: string | null;
  followUpDate?: string | null;
  closingDate?: string | null;
  createdAt: string;
}

export interface SalesSummary {
  total: number;
  byStage: { stage: SalesStage; count: number; value: number }[];
  openPipelineValue: number;
  openCount: number;
  won: { count: number; value: number };
  lost: { count: number; value: number };
  winRate: number | null;
}

// ---- Work sessions (clock in/out) ----
export interface WorkSession {
  id: string;
  date: string;
  clockIn: string;
  clockOut: string | null;
  durationSeconds: number;
  open: boolean;
  note: string | null;
}

export interface ActiveSession {
  id: string;
  employeeId: string;
  employeeName: string | null;
  clockIn: string;
  elapsedSeconds: number;
}

export interface DaySummary {
  employeeId: string;
  date: string;
  sessions: WorkSession[];
  totalSeconds: number;
  open: boolean;
}

// ---- Payroll ----
export interface SalaryStructure {
  id?: string;
  employeeId: string;
  basicDa: number;
  hra: number;
  conveyance: number;
  medical: number;
  gross?: number;
  currency: string;
  bankName: string | null;
  branch: string | null;
  ifsc: string | null;
  accountNo: string | null;
}

export interface SalaryStatement {
  id: string;
  employeeId: string;
  year: number;
  month: number;
  monthName?: string;
  monthDays: number;
  payDays: number;
  basicDa: number;
  hra: number;
  conveyance: number;
  medical: number;
  grossEarned: number;
  epf: number;
  esic: number;
  tds: number;
  pt: number;
  lwf: number;
  advance: number;
  totalDeduction: number;
  netPay: number;
  note: string | null;
  createdAt: string;
}

// ---- Goals ----
export type GoalStatus = 'ON_TRACK' | 'AT_RISK' | 'DELAYED' | 'DONE';

export interface Goal {
  id: string;
  forEmployeeId: string;
  employeeName: string | null;
  setById: string | null;
  title: string;
  description: string | null;
  periodLabel: string | null;
  targetHours: number | null;
  projectId: string | null;
  stageId: string | null;
  dueDate: string | null;
  status: GoalStatus;
  createdAt: string;
}

export interface GoalSummary {
  total: number;
  onTrack: number;
  atRisk: number;
  delayed: number;
  done: number;
}

// ---- Tasks ----
export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'BLOCKED' | 'DONE';

export interface Task {
  id: string;
  projectId: string;
  projectName?: string | null;
  stageId: string | null;
  title: string;
  description: string | null;
  assigneeEmployeeId: string | null;
  assigneeName: string | null;
  estimatedHours: number;
  actualHours: number;
  status: TaskStatus;
  dueDate: string | null;
  createdAt: string;
}

export type TaskBoard = Record<TaskStatus, Task[]>;

// ---- Upcoming projects & ideas ----
export interface ProjectIdea {
  id: string;
  content: string;
  byName: string | null;
  createdAt: string;
}

export interface UpcomingProject {
  id: string;
  title: string;
  description: string | null;
  status: string;
  ideaCount: number;
  ideas: ProjectIdea[];
  createdAt: string;
}

// ---- Sales companies & follow-ups ----
export interface SalesCompanyFollowUp {
  id: string;
  at: string | null;
  note: string;
  createdAt: string;
}

export interface SalesCompany {
  id: string;
  name: string;
  city: string | null;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  meetingType: string | null;
  meetingDate: string | null;
  comments: string | null;
  followUpCount: number;
  followUps: SalesCompanyFollowUp[];
  createdAt: string;
}

// ---- Billable clients (timesheet billable-vs-internal classification) ----
export interface BillableClient {
  id: string;
  name: string;
}

// ---- Billing Tracker ----
export type BillingCurrency = 'INR' | 'USD';
export type BillingPaymentStatus = 'NOT_INVOICED' | 'INVOICED' | 'RECEIVED';
export type BillingInvoiceType = 'PROFORMA' | 'TAX';

export interface BillingInvoice {
  id: string;
  projectId: string;
  stageNo: number;
  stageDescription: string;
  invoiceNumber: string | null;
  invoiceType: BillingInvoiceType | null;
  invoiceDate: string | null;
  currency: BillingCurrency;
  amountBilled: number;
  amountReceived: number;
  amountPending: number;
  receivedOn: string | null;
  taxPercent: number;
  interState: boolean;
  igst: number;
  cgst: number;
  sgst: number;
  taxTotal: number;
  grandTotal: number;
  dollarRateWhileReceived: number | null;
  dollarRateXe: number | null;
  paymentStatus: BillingPaymentStatus;
  notes: string | null;
}

export interface BillingTotals {
  billed: number;
  received: number;
  pending: number;
  tax: number;
  count: number;
}

export interface BillingProject {
  id: string;
  sno: number;
  name: string;
  client: string | null;
  location: string | null;
  projectType: string | null;
  currency: BillingCurrency;
  status: string;
  gstin: string | null;
  notes: string | null;
  invoices: BillingInvoice[];
  totals: BillingTotals;
  createdAt: string;
}

export interface BillingInvoiceDetail extends BillingInvoice {
  project: {
    id: string;
    name: string;
    client: string | null;
    location: string | null;
    projectType: string | null;
    currency: BillingCurrency;
    gstin: string | null;
  };
}

export interface BillingSummary {
  inr: BillingTotals;
  usd: BillingTotals;
}
