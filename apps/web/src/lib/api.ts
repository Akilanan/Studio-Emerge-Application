import axios, { AxiosError } from 'axios';
import type {
  ActiveSession,
  AppraisalResponse,
  AppUser,
  AskerParameter,
  AskerReview,
  AuthUser,
  BillableClient,
  BillingInvoice,
  BillingInvoiceDetail,
  BillingProject,
  BillingSummary,
  DaySummary,
  GenerateLineItemsResult,
  KraReport,
  StageLineItem,
  Employee,
  EmploymentEvent,
  EmploymentEventType,
  EmploymentSummary,
  FeedbackRecord,
  Goal,
  GoalStatus,
  GoalSummary,
  LeaveBalance,
  LeaveRequest,
  Holiday,
  LeaveStatus,
  LeaveType,
  LoginEvent,
  LoginResult,
  PeriodListItem,
  Project,
  ProjectIdea,
  Role,
  RubricVersionListItem,
  RubricView,
  SalaryStatement,
  SalaryStructure,
  SalesCompany,
  SalesCompanyFollowUp,
  SalesOpportunity,
  SalesStage,
  SalesSummary,
  ScorePreviewResult,
  Stage,
  StageVariance,
  Task,
  TaskBoard,
  TaskStatus,
  UpcomingProject,
  WorkSession,
  YearlyReportRow,
} from './types';
import type { CountsDto } from './schemas';
import type { TimelineRecord } from '@/timelines/types';

const TOKEN_KEY = 'detailer.token';

// In dev, baseURL is the relative '/api/v1' proxied by Vite to the local API.
// In a static production build (e.g. Cloudflare Pages) there is no proxy, so set
// VITE_API_BASE_URL at build time to the API's absolute URL, e.g. https://api.dhanvanth.dpdns.org/api/v1
export const api = axios.create({ baseURL: import.meta.env.VITE_API_BASE_URL ?? '/api/v1' });

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}
export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

api.interceptors.request.use((config) => {
  const token = getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (res) => res,
  (error: AxiosError) => {
    if (error.response?.status === 401 && getToken()) {
      setToken(null);
      if (!location.pathname.startsWith('/login')) location.assign('/login');
    }
    return Promise.reject(error);
  },
);

/** Extract a human message from an axios error. */
export function apiError(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { message?: string | string[] } | undefined;
    if (data?.message) return Array.isArray(data.message) ? data.message.join(', ') : data.message;
    return err.message;
  }
  return err instanceof Error ? err.message : 'Unexpected error';
}

// ---- Endpoints ----

export const AuthApi = {
  /** The only sign-in: user ID (username) + password. The token carries the linked employee. */
  loginWithPassword: (username: string, password: string) =>
    api.post<LoginResult>('/auth/login', { username, password }).then((r) => r.data),
  me: () => api.get<AuthUser>('/auth/me').then((r) => r.data),
  /** Self-service: change your own password. */
  changePassword: (currentPassword: string, newPassword: string) =>
    api.patch('/auth/password', { currentPassword, newPassword }).then((r) => r.data),
  /** Admin: recent sign-in audit. */
  loginEvents: (limit = 100) =>
    api.get<LoginEvent[]>('/auth/login-events', { params: { limit } }).then((r) => r.data),
};

export interface EmployeeWriteBody {
  fullName?: string;
  employeeCode?: string;
  detailerLevel?: string;
  joinDate?: string | null;
  isActive?: boolean;
  employmentStatus?: string;
  reportingManagerId?: string | null;
  userId?: string | null;
}

export const EmployeesApi = {
  list: (params?: { level?: string; active?: boolean }) =>
    api.get<Employee[]>('/employees', { params }).then((r) => r.data),
  get: (id: string) => api.get<Employee>(`/employees/${id}`).then((r) => r.data),
  create: (body: EmployeeWriteBody) => api.post<Employee>('/employees', body).then((r) => r.data),
  update: (id: string, body: EmployeeWriteBody) => api.patch<Employee>(`/employees/${id}`, body).then((r) => r.data),
  appraisal: (id: string, year: number) =>
    api.get<AppraisalResponse>(`/employees/${id}/appraisal`, { params: { year } }).then((r) => r.data),
  periods: (id: string, year: number) =>
    api.get<PeriodListItem[]>(`/employees/${id}/periods`, { params: { year } }).then((r) => r.data),
};

export const LeaveApi = {
  list: (params?: { employeeId?: string; status?: LeaveStatus; year?: number }) =>
    api.get<LeaveRequest[]>('/leave', { params }).then((r) => r.data),
  balance: (employeeId: string, year?: number) =>
    api.get<LeaveBalance>('/leave/balance', { params: { employeeId, year } }).then((r) => r.data),
  create: (body: {
    employeeId?: string; type: LeaveType; startDate: string; endDate: string;
    days?: number; hours?: number; reason?: string; dayPart?: 'FULL' | 'FORENOON' | 'AFTERNOON';
  }) => api.post<LeaveRequest>('/leave', body).then((r) => r.data),
  update: (id: string, body: Partial<{ type: LeaveType; startDate: string; endDate: string; days: number; hours: number; reason: string }>) =>
    api.patch<LeaveRequest>(`/leave/${id}`, body).then((r) => r.data),
  cancel: (id: string) => api.patch<LeaveRequest>(`/leave/${id}/cancel`).then((r) => r.data),
  decide: (id: string, status: 'APPROVED' | 'REJECTED', decisionNote?: string) =>
    api.patch<LeaveRequest>(`/leave/${id}/decision`, { status, decisionNote }).then((r) => r.data),
};

export interface AskerInput {
  employeeId?: string;
  department?: string;
  periodLabel?: string;
  reviewDate?: string;
  attitude?: number;
  skills?: number;
  knowledge?: number;
  execution?: number;
  results?: number;
  subScores?: { parameter: AskerParameter; label: string; score: number }[];
  notes?: string;
  attitudeNote?: string;
  skillsNote?: string;
  knowledgeNote?: string;
  executionNote?: string;
  resultsNote?: string;
}

export const AskerApi = {
  list: (employeeId?: string) => api.get<AskerReview[]>('/asker', { params: { employeeId } }).then((r) => r.data),
  get: (id: string) => api.get<AskerReview>(`/asker/${id}`).then((r) => r.data),
  create: (body: AskerInput & { employeeId: string }) => api.post<AskerReview>('/asker', body).then((r) => r.data),
  update: (id: string, body: AskerInput) => api.patch<AskerReview>(`/asker/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/asker/${id}`).then((r) => r.data),
};

export const BillableApi = {
  list: () => api.get<BillableClient[]>('/billable-clients').then((r) => r.data),
  create: (name: string) => api.post<BillableClient>('/billable-clients', { name }).then((r) => r.data),
  remove: (id: string) => api.delete(`/billable-clients/${id}`).then((r) => r.data),
};

export const HolidaysApi = {
  list: (year?: number) => api.get<Holiday[]>('/holidays', { params: { year } }).then((r) => r.data),
  create: (body: { date: string; name: string; year?: number }) =>
    api.post<Holiday>('/holidays', body).then((r) => r.data),
  update: (id: string, body: Partial<{ date: string; name: string }>) =>
    api.patch<Holiday>(`/holidays/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/holidays/${id}`).then((r) => r.data),
};

export type BillingProjectInput = Partial<{
  sno: number;
  name: string;
  client: string | null;
  location: string | null;
  projectType: string | null;
  currency: 'INR' | 'USD';
  status: string;
  gstin: string | null;
  notes: string | null;
}>;

export type BillingInvoiceInput = Partial<{
  stageNo: number;
  stageDescription: string;
  invoiceNumber: string | null;
  invoiceType: 'PROFORMA' | 'TAX' | null;
  invoiceDate: string | null;
  currency: 'INR' | 'USD';
  amountBilled: number;
  amountReceived: number;
  receivedOn: string | null;
  taxPercent: number;
  interState: boolean;
  dollarRateWhileReceived: number | null;
  dollarRateXe: number | null;
  paymentStatus: 'NOT_INVOICED' | 'INVOICED' | 'RECEIVED';
  notes: string | null;
}>;

export const BillingApi = {
  projects: () => api.get<BillingProject[]>('/billing/projects').then((r) => r.data),
  summary: () => api.get<BillingSummary>('/billing/summary').then((r) => r.data),
  invoice: (id: string) => api.get<BillingInvoiceDetail>(`/billing/invoices/${id}`).then((r) => r.data),
  createProject: (body: BillingProjectInput) => api.post<BillingProject>('/billing/projects', body).then((r) => r.data),
  updateProject: (id: string, body: BillingProjectInput) =>
    api.patch<BillingProject>(`/billing/projects/${id}`, body).then((r) => r.data),
  removeProject: (id: string) => api.delete(`/billing/projects/${id}`).then((r) => r.data),
  addInvoice: (projectId: string, body: BillingInvoiceInput) =>
    api.post<BillingInvoice>(`/billing/projects/${projectId}/invoices`, body).then((r) => r.data),
  updateInvoice: (id: string, body: BillingInvoiceInput) =>
    api.patch<BillingInvoice>(`/billing/invoices/${id}`, body).then((r) => r.data),
  removeInvoice: (id: string) => api.delete(`/billing/invoices/${id}`).then((r) => r.data),
};

export const FeedbackApi = {
  list: (employeeId?: string) =>
    api.get<FeedbackRecord[]>('/feedback', { params: { employeeId } }).then((r) => r.data),
  get: (id: string) => api.get<FeedbackRecord>(`/feedback/${id}`).then((r) => r.data),
  create: (body: { employeeId: string; topic: string; managerNotes: string; date?: string }) =>
    api.post<FeedbackRecord>('/feedback', body).then((r) => r.data),
  edit: (id: string, body: Partial<{ topic: string; managerNotes: string }>) =>
    api.patch<FeedbackRecord>(`/feedback/${id}`, body).then((r) => r.data),
  respond: (id: string, employeeResponse: string) =>
    api.patch<FeedbackRecord>(`/feedback/${id}/response`, { employeeResponse }).then((r) => r.data),
  sign: (id: string, party: 'manager' | 'employee', name: string) =>
    api.patch<FeedbackRecord>(`/feedback/${id}/sign`, { party, name }).then((r) => r.data),
};

export const EmploymentApi = {
  events: (employeeId: string) =>
    api.get<EmploymentEvent[]>('/employment/events', { params: { employeeId } }).then((r) => r.data),
  summary: (employeeId: string) =>
    api.get<EmploymentSummary>('/employment/summary', { params: { employeeId } }).then((r) => r.data),
  create: (body: {
    employeeId: string; type: EmploymentEventType; effectiveDate: string;
    amount?: number; currency?: string; title?: string; notes?: string;
  }) => api.post<EmploymentEvent>('/employment/events', body).then((r) => r.data),
  remove: (id: string) => api.delete(`/employment/events/${id}`).then((r) => r.data),
};

export const StagesApi = {
  list: (projectId?: string) =>
    api.get<Stage[]>('/stages', { params: { projectId } }).then((r) => r.data),
  variance: (projectId: string) =>
    api.get<StageVariance>('/stages/variance', { params: { projectId } }).then((r) => r.data),
  create: (body: { projectId: string; name: string; sequence?: number; estimatedHours?: number }) =>
    api.post<Stage>('/stages', body).then((r) => r.data),
  update: (id: string, body: Partial<{ name: string; sequence: number; estimatedHours: number }>) =>
    api.patch<Stage>(`/stages/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/stages/${id}`).then((r) => r.data),
  // Line-item Goals/KRA
  kra: (projectId: string) => api.get<KraReport>('/stages/kra', { params: { projectId } }).then((r) => r.data),
  lineItems: (params: { stageId?: string; projectId?: string }) =>
    api.get<StageLineItem[]>('/stages/line-items', { params }).then((r) => r.data),
  createLineItem: (body: { stageId: string; name: string; floor?: string | null; sequence?: number; estimatedHours?: number }) =>
    api.post<StageLineItem>('/stages/line-items', body).then((r) => r.data),
  generateLineItems: (body: { stageId: string; floors?: string[]; templates: { name: string; estimatedHours?: number }[] }) =>
    api.post<GenerateLineItemsResult>('/stages/line-items/generate', body).then((r) => r.data),
  updateLineItem: (id: string, body: Partial<{ name: string; floor: string | null; sequence: number; estimatedHours: number }>) =>
    api.patch<StageLineItem>(`/stages/line-items/${id}`, body).then((r) => r.data),
  removeLineItem: (id: string) => api.delete(`/stages/line-items/${id}`).then((r) => r.data),
  importLineItems: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return api
      .post<{ rowsParsed: number; projects: number; lineItemsCreated: number; lineItemsUpdated: number }>('/stages/line-items/import', fd)
      .then((r) => r.data);
  },
};

export const SalesApi = {
  list: (params?: { stage?: SalesStage; ownerId?: string }) =>
    api.get<SalesOpportunity[]>('/sales', { params }).then((r) => r.data),
  summary: () => api.get<SalesSummary>('/sales/summary').then((r) => r.data),
  create: (body: Partial<Omit<SalesOpportunity, 'id' | 'ownerName' | 'wonAt' | 'lostAt' | 'createdAt'>>) =>
    api.post<SalesOpportunity>('/sales', body).then((r) => r.data),
  update: (id: string, body: Partial<Omit<SalesOpportunity, 'id' | 'ownerName' | 'wonAt' | 'lostAt' | 'createdAt'>>) =>
    api.patch<SalesOpportunity>(`/sales/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/sales/${id}`).then((r) => r.data),
};

export const ProjectsApi = {
  list: () => api.get<Project[]>('/projects').then((r) => r.data),
};

export interface CreateUserBody {
  /** The login "user ID" — admin-generated, any format, must be unique. */
  username: string;
  /** The login password (min 8 chars). */
  password: string;
  displayName: string;
  role: Role;
  employeeId?: string;
}

export const UsersApi = {
  list: () => api.get<AppUser[]>('/users').then((r) => r.data),
  create: (body: CreateUserBody) => api.post<AppUser>('/users', body).then((r) => r.data),
  update: (id: string, body: Partial<{ displayName: string; role: Role; isActive: boolean; employeeId: string | null }>) =>
    api.patch<AppUser>(`/users/${id}`, body).then((r) => r.data),
  resetPassword: (id: string, password: string) =>
    api.patch(`/users/${id}/password`, { password }).then((r) => r.data),
  remove: (id: string) => api.delete(`/users/${id}`).then((r) => r.data),
};

export interface CreateEvaluationBody {
  projectId: string;
  shopName: string;
  revision?: string;
  qcReviewer?: string;
  drawingDate?: string;
  estimateMinutes: number;
  detailingMinutes: number;
  counts: CountsDto;
}

export const PeriodsApi = {
  create: (body: { employeeId: string; year: number; periodIndex: number }) =>
    api.post<{ id: string }>('/periods', body).then((r) => r.data),
  detail: (id: string) => api.get(`/periods/${id}`).then((r) => r.data),
  addEvaluation: (periodId: string, body: CreateEvaluationBody) =>
    api.post(`/periods/${periodId}/evaluations`, body).then((r) => r.data),
  addSecondary: (periodId: string, body: { rawValue: number; note?: string }) =>
    api.post(`/periods/${periodId}/secondary`, body).then((r) => r.data),
};

export const EvaluationsApi = {
  update: (id: string, body: Partial<CreateEvaluationBody>) =>
    api.patch(`/evaluations/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/evaluations/${id}`).then((r) => r.data),
};

export const ScoreApi = {
  preview: (body: { level: string; estimateMinutes: number; detailingMinutes: number; counts: CountsDto }) =>
    api.post<ScorePreviewResult>('/score/preview', body).then((r) => r.data),
};

export const RubricApi = {
  active: () => api.get<RubricView>('/rubric/active').then((r) => r.data),
  versions: () => api.get<RubricVersionListItem[]>('/rubric/versions').then((r) => r.data),
  get: (id: string) => api.get<RubricView>(`/rubric/versions/${id}`).then((r) => r.data),
  activate: (id: string) => api.patch<RubricView>(`/rubric/versions/${id}/activate`).then((r) => r.data),
};

export interface TimelineEntryInput {
  date: string; // yyyy-mm-dd
  name: string;
  /** Omit (or 0) to start a live clock-in session; set > 0 for completed work. */
  hours?: number;
  timeIn?: string;
  timeOut?: string;
  projects?: string;
  projectType?: string;
  rev?: string;
  descOfWork?: string;
  // architecture
  stages?: string;
  typeOfWork?: string;
  notes?: string;
  // detailing
  client?: string;
  buildingNo?: string;
  level?: string;
  note?: string;
  /** Optional link to a project stage (feeds the variance dashboard). */
  stageId?: string;
  /** Optional link to a stage line item (a drawing/sheet) — the KRA. Forces stageId server-side. */
  lineItemId?: string;
}

export const TimelinesApi = {
  /** New in-app entries for a team (merged on top of the static historical JSON by the dashboards). */
  listEntries: (team: string) =>
    api.get<TimelineRecord[]>(`/timelines/${team}/entries`).then((r) => r.data),
  createEntry: (team: string, body: TimelineEntryInput) =>
    api.post<TimelineRecord>(`/timelines/${team}/entries`, body).then((r) => r.data),
  /** Edit an entry, or clock out of an active session (send `timeOut` + final `hours`). */
  updateEntry: (id: string, body: Partial<TimelineEntryInput>) =>
    api.patch<TimelineRecord>(`/timelines/entries/${id}`, body).then((r) => r.data),
  deleteEntry: (id: string) => api.delete(`/timelines/entries/${id}`).then((r) => r.data),
  /**
   * POST the already-filtered records and trigger a browser save of the returned .xlsx.
   * The dashboard merges the static-JSON baseline with DB entries client-side, so the rows must
   * be sent up — a server query would miss the static baseline.
   */
  async exportXlsx(team: string, rows: Array<Record<string, unknown>>) {
    const res = await api.post('/timelines/export-xlsx', { team, rows }, { responseType: 'blob' });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${team}-timeline.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export const ReportsApi = {
  yearly: (year: number) =>
    api.get<{ year: number; rows: YearlyReportRow[] }>('/reports/yearly', { params: { year } }).then((r) => r.data),
  /** Download the regenerated workbook via authenticated request, then trigger a browser save. */
  async downloadEmployeeXlsx(id: string, year: number, suggestedName: string) {
    const res = await api.get(`/exports/employee/${id}.xlsx`, {
      params: { year },
      responseType: 'blob',
    });
    const url = URL.createObjectURL(res.data as Blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${suggestedName}-${year}.xlsx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export const WorkSessionsApi = {
  clockIn: (body: { employeeId?: string; note?: string }) =>
    api.post<WorkSession>('/worksessions/clock-in', body).then((r) => r.data),
  clockOut: (body: { employeeId?: string; note?: string }) =>
    api.post<WorkSession>('/worksessions/clock-out', body).then((r) => r.data),
  active: () => api.get<ActiveSession[]>('/worksessions/active').then((r) => r.data),
  list: (params: { employeeId: string; date?: string }) =>
    api.get<WorkSession[]>('/worksessions', { params }).then((r) => r.data),
  daySummary: (employeeId: string, date: string) =>
    api.get<DaySummary>('/worksessions/day-summary', { params: { employeeId, date } }).then((r) => r.data),
  update: (id: string, body: Partial<{ clockIn: string; clockOut: string; note: string }>) =>
    api.patch<WorkSession>(`/worksessions/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/worksessions/${id}`).then((r) => r.data),
};

export const PayrollApi = {
  structure: (employeeId: string) =>
    api.get<SalaryStructure>('/payroll/structure', { params: { employeeId } }).then((r) => r.data),
  saveStructure: (body: SalaryStructure) =>
    api.put<SalaryStructure>('/payroll/structure', body).then((r) => r.data),
  statements: (employeeId: string, year?: number) =>
    api.get<SalaryStatement[]>('/payroll/statements', { params: { employeeId, year } }).then((r) => r.data),
  preview: (body: {
    employeeId: string; year: number; month: number; payDays?: number;
    epf?: number; esic?: number; tds?: number; pt?: number; lwf?: number; advance?: number; note?: string;
  }) => api.post<SalaryStatement>('/payroll/preview', body).then((r) => r.data),
  saveStatement: (body: {
    employeeId: string; year: number; month: number; payDays?: number;
    epf?: number; esic?: number; tds?: number; pt?: number; lwf?: number; advance?: number; note?: string;
  }) => api.post<SalaryStatement>('/payroll/statements', body).then((r) => r.data),
  removeStatement: (id: string) => api.delete(`/payroll/statements/${id}`).then((r) => r.data),
};

export const GoalsApi = {
  list: (params?: { employeeId?: string; status?: GoalStatus }) =>
    api.get<Goal[]>('/goals', { params }).then((r) => r.data),
  summary: () => api.get<GoalSummary>('/goals/summary').then((r) => r.data),
  create: (body: {
    forEmployeeId: string; title: string; description?: string; periodLabel?: string;
    targetHours?: number; projectId?: string; stageId?: string; dueDate?: string; status?: GoalStatus;
  }) => api.post<Goal>('/goals', body).then((r) => r.data),
  update: (id: string, body: Partial<{
    title: string; description: string; periodLabel: string; targetHours: number;
    projectId: string; stageId: string; dueDate: string; status: GoalStatus;
  }>) => api.patch<Goal>(`/goals/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/goals/${id}`).then((r) => r.data),
};

export const TasksApi = {
  list: (params?: { projectId?: string; assigneeEmployeeId?: string; status?: TaskStatus }) =>
    api.get<Task[]>('/tasks', { params }).then((r) => r.data),
  board: (projectId: string) =>
    api.get<TaskBoard>('/tasks/board', { params: { projectId } }).then((r) => r.data),
  create: (body: {
    projectId: string; title: string; description?: string; stageId?: string;
    assigneeEmployeeId?: string; estimatedHours?: number; status?: TaskStatus; dueDate?: string;
  }) => api.post<Task>('/tasks', body).then((r) => r.data),
  update: (id: string, body: Partial<{
    title: string; description: string; stageId: string; estimatedHours: number;
    actualHours: number; status: TaskStatus; dueDate: string;
  }>) => api.patch<Task>(`/tasks/${id}`, body).then((r) => r.data),
  assign: (id: string, assigneeEmployeeId: string | null) =>
    api.patch<Task>(`/tasks/${id}/assign`, { assigneeEmployeeId }).then((r) => r.data),
  remove: (id: string) => api.delete(`/tasks/${id}`).then((r) => r.data),
};

export const UpcomingApi = {
  list: () => api.get<UpcomingProject[]>('/upcoming').then((r) => r.data),
  get: (id: string) => api.get<UpcomingProject>(`/upcoming/${id}`).then((r) => r.data),
  create: (body: { title: string; description?: string; status?: string }) =>
    api.post<UpcomingProject>('/upcoming', body).then((r) => r.data),
  update: (id: string, body: Partial<{ title: string; description: string; status: string }>) =>
    api.patch<UpcomingProject>(`/upcoming/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/upcoming/${id}`).then((r) => r.data),
  addIdea: (id: string, content: string) =>
    api.post<ProjectIdea>(`/upcoming/${id}/ideas`, { content }).then((r) => r.data),
  removeIdea: (ideaId: string) => api.delete(`/upcoming/ideas/${ideaId}`).then((r) => r.data),
};

export const SalesCompaniesApi = {
  list: () => api.get<SalesCompany[]>('/sales-companies').then((r) => r.data),
  create: (body: Partial<Omit<SalesCompany, 'id' | 'followUpCount' | 'followUps' | 'createdAt'>> & { name: string }) =>
    api.post<SalesCompany>('/sales-companies', body).then((r) => r.data),
  update: (id: string, body: Partial<Omit<SalesCompany, 'id' | 'followUpCount' | 'followUps' | 'createdAt'>>) =>
    api.patch<SalesCompany>(`/sales-companies/${id}`, body).then((r) => r.data),
  remove: (id: string) => api.delete(`/sales-companies/${id}`).then((r) => r.data),
  addFollowUp: (id: string, body: { at?: string; note: string }) =>
    api.post<SalesCompanyFollowUp>(`/sales-companies/${id}/followups`, body).then((r) => r.data),
  removeFollowUp: (id: string) => api.delete(`/sales-companies/followups/${id}`).then((r) => r.data),
};
