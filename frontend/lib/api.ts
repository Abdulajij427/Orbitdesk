const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

export type Ticket = { id: string; subject: string; requester_name: string; requester_email: string; status: 'open'|'pending'|'resolved'|'closed'; priority: 'low'|'medium'|'high'|'urgent'; assignee_name?: string; updated_at: string; messages?: Message[] };
export type Message = { id: number; body: string; is_internal: boolean; created_at: string; author_name: string };
export type Article = { id: number; title: string; body: string; updated_at: string };

export function token() { return typeof window === 'undefined' ? null : localStorage.getItem('orbitdesk_token'); }
export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { ...options, headers: { 'Content-Type': 'application/json', ...(token() ? { Authorization: `Bearer ${token()}` } : {}), ...options.headers } });
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).detail || 'Something went wrong');
  return response.json();
}
export const getTickets = (query = '') => api<Ticket[]>(`/tickets/${query}`);
export const createTicket = (data: Partial<Ticket>) => api<Ticket>('/tickets/', { method: 'POST', body: JSON.stringify(data) });
export const getDashboard = () => api<{total_tickets:number;open_tickets:number;pending_tickets:number;resolved_tickets:number;recent_tickets:Ticket[]}>('/dashboard/');
export const getArticles = () => api<Article[]>('/articles/');
export const createArticle = (data: Pick<Article,'title'|'body'>) => api<Article>('/articles/', {method:'POST', body:JSON.stringify(data)});
