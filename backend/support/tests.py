import io
import json
from unittest.mock import MagicMock, patch

import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from rest_framework.test import APIClient

from .connectors import sign_payload
from .models import ActionConnector, ActionDelivery, Membership, ProposedAction, TeamInvitation, Ticket


def _signup(client: APIClient, name: str, email: str, org: str, password: str = 'StrongPass!123'):
    res = client.post(
        '/api/auth/signup/',
        {'name': name, 'email': email, 'password': password, 'organization': org},
        format='json',
    )
    assert res.status_code == 201, res.data
    return res.data


def _auth_client(token: str) -> APIClient:
    client = APIClient()
    client.credentials(HTTP_AUTHORIZATION=f'Bearer {token}')
    return client


@pytest.mark.django_db
def test_org_data_isolation_for_tickets_and_team():
    anon = APIClient()
    a = _signup(anon, 'Ada', 'ada@acme.test', 'Acme')
    b = _signup(anon, 'Bob', 'bob@beta.test', 'Beta')

    client_a = _auth_client(a['access'])
    client_b = _auth_client(b['access'])

    ticket_a = client_a.post(
        '/api/tickets/',
        {
            'subject': 'Acme secret billing issue',
            'requester_name': 'Pat',
            'requester_email': 'pat@acme.test',
            'priority': 'urgent',
        },
        format='json',
    )
    assert ticket_a.status_code == 201
    ticket_id = ticket_a.data['id']

    assert client_b.get('/api/tickets/').data == []
    assert client_b.get(f'/api/tickets/{ticket_id}/').status_code == 404

    team_b = client_b.get('/api/team/').data
    emails_b = [m['email'] for m in team_b['members']]
    assert 'bob@beta.test' in emails_b
    assert 'ada@acme.test' not in emails_b


@pytest.mark.django_db
def test_organization_settings_save_and_agent_permission_block():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner One', 'owner@acme.test', 'Acme')
    owner = _auth_client(owner_auth['access'])

    patch_res = owner.patch(
        '/api/organization/',
        {'name': 'Acme Support HQ', 'slug': 'acme-hq', 'timezone': 'UTC', 'ai_reply_limit': 2500},
        format='json',
    )
    assert patch_res.status_code == 200
    assert patch_res.data['name'] == 'Acme Support HQ'
    assert patch_res.data['slug'] == 'acme-hq'
    assert patch_res.data['timezone'] == 'UTC'
    assert patch_res.data['ai_reply_limit'] == 2500

    me = owner.get('/api/me/').data
    assert me['role'] == 'owner'
    assert me['organization']['name'] == 'Acme Support HQ'

    invite_res = owner.post(
        '/api/team/invite/',
        {'name': 'Agent Sam', 'email': 'sam@acme.test', 'role': 'agent', 'password': 'AgentPass!123'},
        format='json',
    )
    assert invite_res.status_code == 201
    assert invite_res.data['mode'] == 'created_account'

    agent_login = anon.post(
        '/api/auth/login/',
        {'username': 'sam@acme.test', 'password': 'AgentPass!123'},
        format='json',
    )
    assert agent_login.status_code == 200
    agent = _auth_client(agent_login.data['access'])

    assert agent.patch('/api/organization/', {'name': 'Hacked'}, format='json').status_code == 403
    assert agent.post('/api/team/invite/', {'email': 'x@acme.test', 'role': 'agent'}, format='json').status_code == 403


@pytest.mark.django_db
def test_invite_token_accept_role_update_and_remove_unassigns_ticket():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'owner@orb.test', 'Orbit')
    owner = _auth_client(owner_auth['access'])

    inv_res = owner.post(
        '/api/team/invite/',
        {'name': 'Priya Shah', 'email': 'priya@orb.test', 'role': 'agent'},
        format='json',
    )
    assert inv_res.status_code == 201
    assert inv_res.data['mode'] == 'invited'
    token = inv_res.data['invitation']['token']

    accept_res = anon.post(
        '/api/auth/accept-invite/',
        {'token': token, 'name': 'Priya Shah', 'password': 'PriyaPass!123'},
        format='json',
    )
    assert accept_res.status_code == 200
    priya_id = accept_res.data['user']['id']
    assert TeamInvitation.objects.get(token=token).status == TeamInvitation.STATUS_ACCEPTED

    role_res = owner.patch(f'/api/team/members/{priya_id}/', {'role': 'admin'}, format='json')
    assert role_res.status_code == 200
    assert role_res.data['role'] == 'admin'

    priya_client = _auth_client(accept_res.data['access'])
    owner_id = owner_auth['user']['id']
    assert priya_client.patch(f'/api/team/members/{owner_id}/', {'role': 'agent'}, format='json').status_code == 403
    assert priya_client.post('/api/team/invite/', {'email': 'a2@orb.test', 'role': 'admin'}, format='json').status_code == 403

    assert owner.patch(f'/api/team/members/{owner_id}/', {'role': 'agent'}, format='json').status_code == 400
    assert owner.delete(f'/api/team/members/{owner_id}/').status_code == 400

    ticket_res = owner.post(
        '/api/tickets/',
        {'subject': 'Login help', 'requester_name': 'Ravi', 'requester_email': 'ravi@c.test', 'priority': 'high'},
        format='json',
    )
    tid = ticket_res.data['id']
    owner.patch(f'/api/tickets/{tid}/', {'assignee': priya_id}, format='json')
    assert Ticket.objects.get(id=tid).assignee_id == priya_id

    del_res = owner.delete(f'/api/team/members/{priya_id}/')
    assert del_res.status_code == 204
    assert Ticket.objects.get(id=tid).assignee_id is None
    assert not Membership.objects.filter(user_id=priya_id).exists()


@pytest.mark.django_db
def test_dashboard_live_metrics_and_revoke_invite():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'dash@orb.test', 'DashOrg')
    owner = _auth_client(owner_auth['access'])

    owner.post(
        '/api/tickets/',
        {'subject': 'Urgent bug', 'requester_name': 'Karan', 'requester_email': 'k@x.test', 'priority': 'urgent'},
        format='json',
    )
    t2 = owner.post(
        '/api/tickets/',
        {'subject': 'Resolved Q', 'requester_name': 'Maya', 'requester_email': 'm@x.test', 'priority': 'low'},
        format='json',
    )
    owner.patch(f"/api/tickets/{t2.data['id']}/", {'status': 'resolved'}, format='json')

    inv = owner.post('/api/team/invite/', {'email': 'pending@orb.test', 'role': 'agent'}, format='json')
    inv_id = inv.data['invitation']['id']

    dash = owner.get('/api/dashboard/').data
    assert dash['total_tickets'] == 2
    assert dash['open_tickets'] == 1
    assert dash['resolved_tickets'] == 1
    assert dash['resolution_rate'] == 50
    assert dash['team_count'] == 1
    assert dash['pending_invites_count'] == 1
    assert dash['priority_breakdown']['urgent'] == 1
    assert dash['priority_breakdown']['low'] == 1

    assert owner.delete(f'/api/team/invitations/{inv_id}/').status_code == 204
    assert owner.get('/api/dashboard/').data['pending_invites_count'] == 0


@pytest.mark.django_db
def test_audit_logs_password_reset_bulk_update_and_csv_export():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'sec@orb.test', 'SecOrg')
    owner = _auth_client(owner_auth['access'])
    other_auth = _signup(anon, 'Other', 'other@other.test', 'OtherOrg')
    other = _auth_client(other_auth['access'])

    res = owner.patch(
        '/api/organization/',
        {'brand_color': '#10b981', 'plan_tier': 'enterprise'},
        format='json',
    )
    assert res.status_code == 200
    assert res.data['brand_color'] == '#10b981'
    assert res.data['plan_tier'] == 'enterprise'

    logs = owner.get('/api/audit-logs/')
    assert logs.status_code == 200
    assert any(log['action'] == 'organization.updated' for log in logs.data)

    t1 = owner.post(
        '/api/tickets/',
        {'subject': 'T1', 'requester_name': 'A', 'requester_email': 'a@x.test', 'priority': 'high'},
        format='json',
    ).data['id']
    t_other = other.post(
        '/api/tickets/',
        {'subject': 'Other Secret', 'requester_name': 'B', 'requester_email': 'b@x.test', 'priority': 'low'},
        format='json',
    ).data['id']

    bulk = owner.post(
        '/api/tickets/bulk_update/',
        {'ids': [t1, t_other], 'status': 'resolved'},
        format='json',
    )
    assert bulk.status_code == 200
    assert bulk.data['updated'] == 1
    assert Ticket.objects.get(id=t1).status == 'resolved'
    assert Ticket.objects.get(id=t_other).status == 'open'

    csv_res = owner.get('/api/tickets/export_csv/')
    assert csv_res.status_code == 200
    assert 'text/csv' in csv_res['Content-Type']
    csv_text = csv_res.content.decode('utf-8')
    assert 'T1' in csv_text
    assert 'Other Secret' not in csv_text

    with pytest.MonkeyPatch.context() as mp:
        from django.conf import settings
        mp.setattr(settings, 'DEBUG', True)
        req_res = anon.post('/api/auth/password-reset/request/', {'email': 'sec@orb.test'}, format='json')
        assert req_res.status_code == 200
        uid = req_res.data['uid']
        token = req_res.data['token']

        confirm_res = anon.post(
            '/api/auth/password-reset/confirm/',
            {'uid': uid, 'token': token, 'new_password': 'NewStrongPass!456'},
            format='json',
        )
        assert confirm_res.status_code == 200

    login = anon.post(
        '/api/auth/login/',
        {'username': 'sec@orb.test', 'password': 'NewStrongPass!456'},
        format='json',
    )
    assert login.status_code == 200


@pytest.mark.django_db
def test_customer_portal_and_inbound_email_webhook_with_round_robin():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'p9@orb.test', 'PortalOrg')
    owner = _auth_client(owner_auth['access'])
    slug = owner.get('/api/me/').data['organization']['slug']

    info = anon.get(f'/api/public/portal/{slug}/')
    assert info.status_code == 200
    assert info.data['name'] == 'PortalOrg'

    sub = anon.post(
        f'/api/public/portal/{slug}/tickets/',
        {
            'subject': 'Cannot reset MFA',
            'requester_name': 'Neha',
            'requester_email': 'neha@customer.test',
            'body': 'My authenticator code stopped working.',
            'priority': 'high',
        },
        format='json',
    )
    assert sub.status_code == 201
    t1 = Ticket.objects.get(id=sub.data['id'])
    assert 'portal' in t1.tags
    assert t1.assignee_id == owner_auth['user']['id']

    hook = anon.post(
        f'/api/webhooks/inbound-email/{slug}/',
        {
            'from_email': 'rahul@customer.test',
            'from_name': 'Rahul',
            'subject': 'Invoice copy needed',
            'body': 'Please send last month PDF invoice.',
        },
        format='json',
    )
    assert hook.status_code == 201
    t2 = Ticket.objects.get(id=hook.data['id'])
    assert 'email' in t2.tags
    assert t2.assignee_id == owner_auth['user']['id']


@pytest.mark.django_db
def test_orbitdesk_v2_triggers_and_macros_workflow_engine():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'v2@orb.test', 'OrbitV2')
    owner = _auth_client(owner_auth['access'])

    tr = owner.post(
        '/api/triggers/',
        {
            'name': 'Escalate Refunds',
            'condition_field': 'subject',
            'condition_operator': 'contains',
            'condition_value': 'refund',
            'action_set_priority': 'urgent',
            'action_add_tag': 'billing',
        },
        format='json',
    )
    assert tr.status_code == 201
    trigger_id = tr.data['id']

    ticket = owner.post(
        '/api/tickets/',
        {
            'subject': 'Need urgent refund for invoice',
            'requester_name': 'Asha',
            'requester_email': 'asha@c.test',
            'priority': 'low',
        },
        format='json',
    )
    assert ticket.status_code == 201
    t = Ticket.objects.get(id=ticket.data['id'])
    assert t.priority == 'urgent'
    assert 'billing' in t.tags
    assert owner.get(f'/api/triggers/{trigger_id}/').data['execution_count'] == 1

    macro = owner.post(
        '/api/macros/',
        {
            'name': 'Refund Approved',
            'body': 'Your refund has been processed and will reflect in 3-5 business days.',
            'set_status': 'resolved',
            'add_tag': 'refund-done',
        },
        format='json',
    )
    assert macro.status_code == 201

    applied = owner.post(
        f'/api/tickets/{t.id}/apply_macro/',
        {'macro_id': macro.data['id']},
        format='json',
    )
    assert applied.status_code == 200
    assert applied.data['ticket']['status'] == 'resolved'
    assert 'refund-done' in applied.data['ticket']['tags']
    assert '3-5 business days' in applied.data['message']['body']


@pytest.mark.django_db
def test_orbitdesk_v3_whatsapp_webhook_and_csat_dashboard():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'v3@orb.test', 'OrbitV3')
    owner = _auth_client(owner_auth['access'])
    slug = owner.get('/api/me/').data['organization']['slug']

    wa = anon.post(
        f'/api/webhooks/whatsapp/{slug}/',
        {'from': '+919999988888', 'name': 'Rohan', 'body': 'Order #55 is delayed'},
        format='json',
    )
    assert wa.status_code == 201
    ticket_id = wa.data['id']
    t = Ticket.objects.get(id=ticket_id)
    assert t.channel == 'whatsapp'
    assert 'whatsapp' in t.tags

    csat = anon.post(
        f'/api/public/csat/{ticket_id}/',
        {'rating': 'good', 'comment': 'Super fast help!'},
        format='json',
    )
    assert csat.status_code == 200

    dash = owner.get('/api/dashboard/').data
    assert dash['csat_score'] == 100
    assert dash['csat_good_count'] == 1
    assert dash['channel_breakdown']['whatsapp'] == 1


@pytest.mark.django_db
def test_orbitdesk_v4_action_engine_guardrails_and_hitl_approvals():
    anon = APIClient()
    a = _signup(anon, 'Owner A', 'v4a@orb.test', 'OrbitV4A')
    b = _signup(anon, 'Owner B', 'v4b@orb.test', 'OrbitV4B')
    client_a = _auth_client(a['access'])
    client_b = _auth_client(b['access'])

    # Create a ticket with refund intent -> automatically creates pending ProposedAction
    ticket = client_a.post(
        '/api/tickets/',
        {
            'subject': 'Refund request for $120 charge',
            'requester_name': 'Sonia',
            'requester_email': 'sonia@c.test',
            'body': 'Please issue a refund of $120 asap.',
        },
        format='json',
    )
    assert ticket.status_code == 201
    tid = ticket.data['id']

    actions = client_a.get(f'/api/actions/?ticket={tid}').data
    assert len(actions) >= 1
    refund_action = next(act for act in actions if act['action_type'] == 'refund')
    assert refund_action['status'] == 'pending'
    assert refund_action['amount'] == 120.0
    assert refund_action['risk_level'] == 'high'

    # Multi-tenant isolation: Org B cannot read or approve Org A's action
    assert client_b.get('/api/actions/').data == []
    assert client_b.post(f"/api/actions/{refund_action['id']}/approve/").status_code == 404

    # 1-click Approve executes action and blocks double-approval
    approved = client_a.post(
        f"/api/actions/{refund_action['id']}/approve/",
        {'review_note': 'Verified receipt'},
        format='json',
    )
    assert approved.status_code == 200
    assert approved.data['status'] == 'approved'
    assert 'refund-approved' in Ticket.objects.get(id=tid).tags

    double_approve = client_a.post(f"/api/actions/{refund_action['id']}/approve/")
    assert double_approve.status_code == 400

    # Turn OFF HITL mode with $50 cap: small low-risk action auto-executes, $99 refund stays pending
    client_a.patch(
        '/api/organization/',
        {'ai_action_require_approval': False, 'ai_action_max_auto_amount': 50.0, 'auto_resolve_threshold': 0.80},
        format='json',
    )

    small_esc = client_a.post(
        '/api/actions/',
        {
            'ticket': tid,
            'action_type': 'priority_escalation',
            'title': 'Auto escalate ticket',
            'confidence': 0.92,
        },
        format='json',
    )
    assert small_esc.status_code == 201
    assert small_esc.data['status'] == 'auto_executed'

    over_cap = client_a.post(
        '/api/actions/',
        {
            'ticket': tid,
            'action_type': 'refund',
            'title': 'Large refund $99',
            'amount': 99.0,
            'confidence': 0.95,
        },
        format='json',
    )
    assert over_cap.status_code == 201
    assert over_cap.data['status'] == 'pending'
    assert 'exceeds auto-approval cap' in over_cap.data['guardrail_reason']

    rejected = client_a.post(
        f"/api/actions/{over_cap.data['id']}/reject/",
        {'review_note': 'Needs manager review'},
        format='json',
    )
    assert rejected.status_code == 200
    assert rejected.data['status'] == 'rejected'


@pytest.mark.django_db
def test_orbitdesk_v5_2way_threading_attachments_and_signed_webhooks():
    anon = APIClient()
    a = _signup(anon, 'Owner A', 'v5a@orb.test', 'OrbitV5A')
    b = _signup(anon, 'Owner B', 'v5b@orb.test', 'OrbitV5B')
    client_a = _auth_client(a['access'])
    client_b = _auth_client(b['access'])
    slug = client_a.get('/api/me/').data['organization']['slug']

    # 1. Email inbound threading via In-Reply-To & Reference Code
    first_email = anon.post(
        f'/api/webhooks/inbound-email/{slug}/',
        {
            'from_email': 'client@example.test',
            'from_name': 'Vikram',
            'subject': 'Invoice help',
            'body': 'Initial question',
            'message_id': '<msg-101@example.test>',
        },
        format='json',
    )
    assert first_email.status_code == 201
    ticket_id = first_email.data['id']
    ref_code = first_email.data['reference']
    assert ref_code.startswith('OD-')

    reply_email = anon.post(
        f'/api/webhooks/inbound-email/{slug}/',
        {
            'from_email': 'client@example.test',
            'subject': 'Re: Invoice help',
            'body': 'Follow-up via In-Reply-To',
            'in_reply_to': '<msg-101@example.test>',
        },
        format='json',
    )
    assert reply_email.status_code == 200
    assert reply_email.data['threaded'] is True
    assert reply_email.data['id'] == ticket_id

    ref_reply = anon.post(
        f'/api/webhooks/inbound-email/{slug}/',
        {
            'from_email': 'client@example.test',
            'subject': f'[{ref_code}] Extra detail',
            'body': 'Matched by reference code',
        },
        format='json',
    )
    assert ref_reply.status_code == 200
    assert ref_reply.data['threaded'] is True
    assert ref_reply.data['id'] == ticket_id

    # 2. WhatsApp threading by customer phone
    wa1 = anon.post(
        f'/api/webhooks/whatsapp/{slug}/',
        {'from': '+919876543210', 'name': 'Meera', 'body': 'Hi need help'},
        format='json',
    )
    assert wa1.status_code == 201
    wa2 = anon.post(
        f'/api/webhooks/whatsapp/{slug}/',
        {'from': '+919876543210', 'name': 'Meera', 'body': 'Still waiting on update'},
        format='json',
    )
    assert wa2.status_code == 200
    assert wa2.data['threaded'] is True
    assert wa2.data['id'] == wa1.data['id']

    # 3. File attachment upload via multipart/form-data
    upload = SimpleUploadedFile('receipt.txt', b'Invoice #123 paid', content_type='text/plain')
    msg_res = client_a.post(
        f'/api/tickets/{ticket_id}/messages/',
        {'body': 'Here is your receipt', 'is_internal': 'false', 'attachments': upload},
        format='multipart',
    )
    assert msg_res.status_code == 201
    assert len(msg_res.data['attachments']) == 1
    assert msg_res.data['attachments'][0]['filename'] == 'receipt.txt'

    # 4. Signed HMAC connector + mocked live delivery
    conn = client_a.post(
        '/api/connectors/',
        {
            'name': 'Ops Slack',
            'connector_type': 'slack',
            'endpoint_url': 'https://hooks.example.test/slack',
            'is_active': True,
        },
        format='json',
    )
    assert conn.status_code == 201
    conn_id = conn.data['id']

    # Org B cannot view or test Org A's connector
    assert client_b.get('/api/connectors/').data == []
    assert client_b.post(f'/api/connectors/{conn_id}/test/').status_code == 404

    # Verify HMAC signature format
    sig = sign_payload('whsec_test', b'{"ok":true}')
    assert sig.startswith('sha256=') and len(sig) == 71

    mock_resp = MagicMock()
    mock_resp.status = 200
    mock_resp.read.return_value = b'{"received": true}'
    mock_resp.__enter__.return_value = mock_resp

    with patch('support.connectors.urllib.request.urlopen', return_value=mock_resp) as mocked_open:
        ping = client_a.post(f'/api/connectors/{conn_id}/test/')
        assert ping.status_code == 200
        assert ping.data['success'] is True
        assert ping.data['response_status'] == 200
        assert mocked_open.called
        sent_req = mocked_open.call_args[0][0]
        assert sent_req.headers.get('X-orbitdesk-signature', '').startswith('sha256=')