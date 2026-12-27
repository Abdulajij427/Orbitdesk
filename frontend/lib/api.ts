const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

export type Role = 'owner' | 'admin' | 'agent';

export type Organization = {
  id: string;
  name: string;
  slug: string;
  timezone: string;
  ai_reply_limit: number;
  brand_color?: string;
  plan_tier?: 'free' | 'pro' | 'enterprise';
  auto_resolve_enabled?: boolean;
  auto_resolve_threshold?: number;
  ai_actions_enabled?: boolean;
  ai_action_require_approval?: boolean;
  ai_action_max_auto_amount?: number;
  created_at?: string;
};

export type AuditLogEntry = {
  id: string;
  action: string;
  target: string;
  metadata: Record<string, unknown>;
  actor_name: string;
  created_at: string;
};

export type UserProfile = {
  user: {
    id: number;
    username: string;
    email: string;
    first_name: string;
    last_name: string;
  };
  role: Role;
  organization: Organization | null;
};

export type MessageAttachment = {
  id: string;
  filename: string;
  content_type: string;
  file_size: number;
  url: string | null;
  uploaded_at: string;
};

export type Message = {
  id: string;
  author: number | null;
  author_name: string;
  body: string;
  is_internal: boolean;
  direction?: 'inbound' | 'outbound' | 'internal';
  channel?: 'api' | 'portal' | 'email' | 'widget' | 'whatsapp';
  external_message_id?: string;
  delivery_status?: 'pending' | 'sent' | 'delivered' | 'failed';
  attachments?: MessageAttachment[];
  created_at: string;
};

export type Ticket = {
  id: string;
  reference_code?: string;
  external_thread_id?: string;
  subject: string;
  requester_name: string;
  requester_email: string;
  status: 'open' | 'pending' | 'resolved' | 'closed';
  priority: 'low' | 'medium' | 'high' | 'urgent';
  assignee: number | null;
  assignee_name: string | null;
  tags: string[];
  channel?: 'api' | 'portal' | 'email' | 'widget' | 'whatsapp';
  ai_resolved?: boolean;
  csat_rating?: 'good' | 'bad' | null;
  csat_comment?: string;
  created_at: string;
  updated_at: string;
  messages: Message[];
};

export type Agent = {
  id: number;
  name: string;
  email: string;
  role: Role;
  membership_id?: number | null;
};

export type TeamInvitation = {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'agent';
  token: string;
  status: 'pending' | 'accepted' | 'revoked';
  invited_by_name: string | null;
  created_at: string;
};

export type TrendPoint = {
  date: string;
  label: string;
  created: number;
  resolved: number;
};

export type AgentWorkloadRow = {
  id: number;
  name: string;
  role: Role;
  open: number;
  pending: number;
  resolved: number;
  total: number;
};

export type DashboardData = {
  total_tickets: number;
  open_tickets: number;
  pending_tickets: number;
  resolved_tickets: number;
  closed_tickets: number;
  unassigned_tickets: number;
  ai_assisted_replies: number;
  ai_resolved_count?: number;
  ai_reply_limit: number;
  ai_helpful_count: number;
  ai_downvote_count: number;
  csat_score?: number | null;
  csat_good_count?: number;
  csat_bad_count?: number;
  pending_actions_count?: number;
  approved_actions_count?: number;
  rejected_actions_count?: number;
  auto_executed_actions_count?: number;
  resolution_rate: number;
  avg_resolution_hours: number | null;
  team_count: number;
  pending_invites_count: number;
  article_count: number;
  priority_breakdown: {
    low: number;
    medium: number;
    high: number;
    urgent: number;
  };
  channel_breakdown?: {
    portal: number;
    email: number;
    widget: number;
    whatsapp: number;
    api: number;
  };
  trend_7d: TrendPoint[];
  agent_workload: AgentWorkloadRow[];
  recent_tickets: Ticket[];
};

export type Citation = {
  id: number;
  article_id: string;
  title: string;
  source_type: string;
  chunk_index: number;
  excerpt: string;
  score: number;
};

export type AIReplyResponse = {
  id: string;
  ticket: string;
  draft: string;
  citations: Citation[];
  confidence: number;
  model: string;
  source_mode: 'openai' | 'fallback';
  rating: 'up' | 'down' | null;
  feedback_note: string;
  created_at: string;
};

export type Article = {
  id: string;
  title: string;
  body: string;
  file_url: string | null;
  source_type: 'text' | 'pdf' | 'docx' | 'txt';
  status: 'processing' | 'indexed' | 'failed';
  chunk_count: number;
  error_message: string;
  created_at: string;
  updated_at: string;
};

export type Macro = {
  id: string;
  name: string;
  body: string;
  set_status: '' | Ticket['status'];
  set_priority: '' | Ticket['priority'];
  add_tag: string;
  is_active: boolean;
  created_at: string;
};

export type TriggerRule = {
  id: string;
  name: string;
  is_active: boolean;
  condition_field: 'subject' | 'body' | 'requester_email' | 'priority';
  condition_operator: 'contains' | 'equals';
  condition_value: string;
  action_set_status: '' | Ticket['status'];
  action_set_priority: '' | Ticket['priority'];
  action_add_tag: string;
  action_assign_to: number | null;
  action_assign_to_name: string | null;
  execution_count: number;
  created_at: string;
};

export type ProposedAction = {
  id: string;
  ticket: string;
  ticket_subject: string;
  ticket_reference?: string;
  requester_name: string;
  requester_email: string;
  action_type:
    | 'refund'
    | 'credit'
    | 'account_update'
    | 'priority_escalation'
    | 'ticket_resolve'
    | 'subscription_cancel';
  title: string;
  rationale: string;
  payload: Record<string, unknown>;
  amount: number | null;
  confidence: number;
  risk_level: 'low' | 'medium' | 'high';
  status: 'pending' | 'approved' | 'rejected' | 'auto_executed';
  guardrail_reason: string;
  execution_result: Record<string, unknown>;
  reviewed_by: number | null;
  reviewed_by_name: string | null;
  reviewed_at: string | null;
  review_note: string;
  created_at: string;
  updated_at: string;
};

export type ActionConnector = {
  id: string;
  name: string;
  connector_type: 'slack' | 'stripe' | 'generic_webhook';
  endpoint_url: string;
  signing_secret_preview: string;
  event_types: string[];
  is_active: boolean;
  last_status_code: number | null;
  last_triggered_at: string | null;
  created_at: string;
};

export type ActionDelivery = {
  id: string;
  connector: string;
  connector_name: string;
  proposed_action: string | null;
  idempotency_key: string;
  request_payload: Record<string, unknown>;
  response_status: number | null;
  response_body: string;
  success: boolean;
  created_at: string;
};

export function token(): string | null {
  if (typeof window === 'undefined') return null;
  return window.localStorage.getItem('orbitdesk_token');
}

export function logout() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem('orbitdesk_token');
  window.location.href = '/auth';
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const authToken = token();
  const isFormData = options.body instanceof FormData;
  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    ...((options.headers as Record<string, string>) || {}),
  };

  const res = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && typeof window !== 'undefined') {
    window.localStorage.removeItem('orbitdesk_token');
    if (window.location.pathname !== '/auth') {
      window.location.href = '/auth';
    }
    throw new Error('Session expired. Please sign in again.');
  }

  if (!res.ok) {
    const text = await res.text();
    let message = text || `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      message = parsed.detail || Object.values(parsed).flat().join(' ') || JSON.stringify(parsed);
    } catch {
      // keep raw text
    }
    throw new Error(message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const getMe = () => api<UserProfile>('/me/');

export const updateOrganization = (
  data: Partial<
    Pick<
      Organization,
      | 'name'
      | 'slug'
      | 'timezone'
      | 'ai_reply_limit'
      | 'brand_color'
      | 'plan_tier'
      | 'auto_resolve_enabled'
      | 'auto_resolve_threshold'
      | 'ai_actions_enabled'
      | 'ai_action_require_approval'
      | 'ai_action_max_auto_amount'
    >
  >
) =>
  api<Organization>('/organization/', {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export const getAuditLogs = () => api<AuditLogEntry[]>('/audit-logs/');
export const getDashboard = () => api<DashboardData>('/dashboard/');
export const getAgents = () => api<Agent[]>('/agents/');

export const getTeam = () =>
  api<{ members: Agent[]; invitations: TeamInvitation[] }>('/team/');

export const inviteTeamMember = (data: {
  name?: string;
  email: string;
  role: 'admin' | 'agent';
  password?: string;
}) =>
  api<{
    mode: 'added_existing' | 'created_account' | 'invited';
    member?: Agent;
    invitation?: TeamInvitation;
  }>('/team/invite/', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateMemberRole = (userId: number, role: Role) =>
  api<Agent>(`/team/members/${userId}/`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });

export const removeTeamMember = (userId: number) =>
  api<void>(`/team/members/${userId}/`, { method: 'DELETE' });

export const revokeInvitation = (inviteId: string) =>
  api<void>(`/team/invitations/${inviteId}/`, { method: 'DELETE' });

export const getTickets = (query = '') => api<Ticket[]>(`/tickets/${query}`);
export const getTicket = (id: string) => api<Ticket>(`/tickets/${id}/`);

export const createTicket = (data: {
  subject: string;
  requester_name: string;
  requester_email: string;
  priority?: Ticket['priority'];
  body?: string;
  tags?: string[];
}) =>
  api<Ticket>('/tickets/', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateTicket = (
  id: string,
  data: Partial<Pick<Ticket, 'status' | 'priority' | 'assignee' | 'tags'>>
) =>
  api<Ticket>(`/tickets/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export const bulkUpdateTickets = (
  ids: string[],
  data: { status?: Ticket['status']; priority?: Ticket['priority'] }
) =>
  api<{ updated: number }>('/tickets/bulk_update/', {
    method: 'POST',
    body: JSON.stringify({ ids, ...data }),
  });

export async function downloadTicketsCsv(query = '') {
  const authToken = token();
  const res = await fetch(`${API_URL}/tickets/export_csv/${query}`, {
    headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
  });
  if (!res.ok) throw new Error('Failed to export tickets CSV.');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'orbitdesk-tickets.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const postTicketMessage = (
  id: string,
  data: { body: string; is_internal: boolean; files?: File[] }
) => {
  if (data.files && data.files.length > 0) {
    const formData = new FormData();
    formData.append('body', data.body);
    formData.append('is_internal', String(data.is_internal));
    data.files.forEach((f) => formData.append('attachments', f));
    return api<Message>(`/tickets/${id}/messages/`, {
      method: 'POST',
      body: formData,
    });
  }
  return api<Message>(`/tickets/${id}/messages/`, {
    method: 'POST',
    body: JSON.stringify({ body: data.body, is_internal: data.is_internal }),
  });
};

export const generateAiReply = (id: string) =>
  api<AIReplyResponse>(`/tickets/${id}/ai_reply/`, { method: 'POST' });

export const submitAiFeedback = (
  id: string,
  data: { log_id: string; rating: 'up' | 'down'; feedback_note?: string }
) =>
  api<AIReplyResponse>(`/tickets/${id}/ai_feedback/`, {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const getArticles = () => api<Article[]>('/articles/');

export const createArticle = (data: { title: string; body: string }) =>
  api<Article>('/articles/', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const uploadKnowledgeFile = (file: File, title?: string) => {
  const formData = new FormData();
  formData.append('file', file);
  if (title?.trim()) formData.append('title', title.trim());
  return api<Article>('/articles/upload/', {
    method: 'POST',
    body: formData,
  });
};

export const reindexArticle = (id: string) =>
  api<Article>(`/articles/${id}/reindex/`, { method: 'POST' });

export const deleteArticle = (id: string) =>
  api<void>(`/articles/${id}/`, { method: 'DELETE' });

export const getMacros = () => api<Macro[]>('/macros/');
export const createMacro = (data: Partial<Macro>) =>
  api<Macro>('/macros/', { method: 'POST', body: JSON.stringify(data) });
export const deleteMacro = (id: string) =>
  api<void>(`/macros/${id}/`, { method: 'DELETE' });
export const applyMacroToTicket = (ticketId: string, macroId: string) =>
  api<{ ticket: Ticket; message: Message }>(`/tickets/${ticketId}/apply_macro/`, {
    method: 'POST',
    body: JSON.stringify({ macro_id: macroId }),
  });

export const getTriggers = () => api<TriggerRule[]>('/triggers/');
export const createTrigger = (data: Partial<TriggerRule>) =>
  api<TriggerRule>('/triggers/', { method: 'POST', body: JSON.stringify(data) });
export const updateTrigger = (id: string, data: Partial<TriggerRule>) =>
  api<TriggerRule>(`/triggers/${id}/`, { method: 'PATCH', body: JSON.stringify(data) });
export const deleteTrigger = (id: string) =>
  api<void>(`/triggers/${id}/`, { method: 'DELETE' });

// OrbitDesk v4.0 — AI Action Engine & Human-in-the-Loop Approvals
export const getActions = (query = '') => {
  if (!query || query === 'all') return api<ProposedAction[]>('/actions/');
  if (query.startsWith('?')) return api<ProposedAction[]>(`/actions/${query}`);
  return api<ProposedAction[]>(`/actions/?status=${query}`);
};

export const createProposedAction = (data: {
  ticket: string;
  action_type: ProposedAction['action_type'];
  title: string;
  rationale?: string;
  amount?: number | null;
  confidence?: number;
}) =>
  api<ProposedAction>('/actions/', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const approveAction = (id: string, review_note = '') =>
  api<ProposedAction>(`/actions/${id}/approve/`, {
    method: 'POST',
    body: JSON.stringify({ review_note }),
  });

export const rejectAction = (id: string, review_note = '') =>
  api<ProposedAction>(`/actions/${id}/reject/`, {
    method: 'POST',
    body: JSON.stringify({ review_note }),
  });

export const proposeTicketActions = (ticketId: string) =>
  api<ProposedAction[]>(`/tickets/${ticketId}/propose_actions/`, {
    method: 'POST',
  });

// OrbitDesk v5.0 — Live External Action Connectors
export const getConnectors = () => api<ActionConnector[]>('/connectors/');

export const createConnector = (data: {
  name: string;
  connector_type: ActionConnector['connector_type'];
  endpoint_url: string;
  event_types?: string[];
  is_active?: boolean;
}) =>
  api<ActionConnector>('/connectors/', {
    method: 'POST',
    body: JSON.stringify(data),
  });

export const updateConnector = (id: string, data: Partial<ActionConnector>) =>
  api<ActionConnector>(`/connectors/${id}/`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });

export const deleteConnector = (id: string) =>
  api<void>(`/connectors/${id}/`, { method: 'DELETE' });

export const testConnector = (id: string) =>
  api<ActionDelivery>(`/connectors/${id}/test/`, { method: 'POST' });