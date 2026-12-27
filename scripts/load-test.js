import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  scenarios: {
    api_crud: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: 15 },
        { duration: '40s', target: 50 },
        { duration: '20s', target: 0 },
      ],
      exec: 'crudFlow',
    },
    threading_burst: {
      executor: 'per-vu-iterations',
      vus: 10,
      iterations: 2,
      startTime: '15s',
      exec: 'emailThreadingFlow',
    },
  },
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.02'],
  },
};

const BASE = __ENV.API_URL || 'http://localhost:8000/api';
const TOKEN = __ENV.JWT_TOKEN || '';
const ORG_SLUG = __ENV.ORG_SLUG || '';

export function crudFlow() {
  if (!TOKEN) return;
  const headers = { Authorization: `Bearer ${TOKEN}` };

  const tRes = http.get(`${BASE}/tickets/`, { headers });
  check(tRes, { 'tickets 200': (r) => r.status === 200 });

  const dRes = http.get(`${BASE}/dashboard/`, { headers });
  check(dRes, { 'dashboard 200': (r) => r.status === 200 });

  const aRes = http.get(`${BASE}/actions/`, { headers });
  check(aRes, { 'actions 200': (r) => r.status === 200 });

  sleep(0.5);
}

export function emailThreadingFlow() {
  if (!ORG_SLUG) return;
  const payload = JSON.stringify({
    from_email: 'loadtest@customer.test',
    from_name: 'Load Test User',
    subject: 'Re: Load Test Thread',
    body: `Concurrent reply at ${Date.now()}`,
  });
  const res = http.post(`${BASE}/webhooks/inbound-email/${ORG_SLUG}/`, payload, {
    headers: { 'Content-Type': 'application/json' },
  });
  check(res, { 'webhook ok (200/201)': (r) => r.status === 200 || r.status === 201 });
}