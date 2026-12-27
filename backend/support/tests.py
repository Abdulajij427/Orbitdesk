import pytest
from rest_framework.test import APIClient

from .models import Membership, TeamInvitation, Ticket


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

    # Org B cannot list or fetch Org A's ticket
    assert client_b.get('/api/tickets/').data == []
    assert client_b.get(f'/api/tickets/{ticket_id}/').status_code == 404

    # Org B cannot see Org A's members
    team_b = client_b.get('/api/team/').data
    emails_b = [m['email'] for m in team_b['members']]
    assert 'bob@beta.test' in emails_b
    assert 'ada@acme.test' not in emails_b


@pytest.mark.django_db
def test_organization_settings_save_and_agent_permission_block():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner One', 'owner@acme.test', 'Acme')
    owner = _auth_client(owner_auth['access'])

    # Owner can update org settings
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

    # /api/me/ reflects updated org and owner role
    me = owner.get('/api/me/').data
    assert me['role'] == 'owner'
    assert me['organization']['name'] == 'Acme Support HQ'

    # Invite an agent with temp password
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

    # Agent CANNOT modify org settings or invite members
    assert agent.patch('/api/organization/', {'name': 'Hacked'}, format='json').status_code == 403
    assert agent.post('/api/team/invite/', {'email': 'x@acme.test', 'role': 'agent'}, format='json').status_code == 403


@pytest.mark.django_db
def test_invite_token_accept_role_update_and_remove_unassigns_ticket():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'owner@orb.test', 'Orbit')
    owner = _auth_client(owner_auth['access'])

    # Create pending invite (no password)
    inv_res = owner.post(
        '/api/team/invite/',
        {'name': 'Priya Shah', 'email': 'priya@orb.test', 'role': 'agent'},
        format='json',
    )
    assert inv_res.status_code == 201
    assert inv_res.data['mode'] == 'invited'
    token = inv_res.data['invitation']['token']

    # Accept invite via public endpoint
    accept_res = anon.post(
        '/api/auth/accept-invite/',
        {'token': token, 'name': 'Priya Shah', 'password': 'PriyaPass!123'},
        format='json',
    )
    assert accept_res.status_code == 200
    priya_id = accept_res.data['user']['id']
    assert TeamInvitation.objects.get(token=token).status == TeamInvitation.STATUS_ACCEPTED

    # Owner promotes Priya to admin
    role_res = owner.patch(f'/api/team/members/{priya_id}/', {'role': 'admin'}, format='json')
    assert role_res.status_code == 200
    assert role_res.data['role'] == 'admin'

    # Admin CANNOT promote to owner or demote owner
    priya_client = _auth_client(accept_res.data['access'])
    owner_id = owner_auth['user']['id']
    assert priya_client.patch(f'/api/team/members/{owner_id}/', {'role': 'agent'}, format='json').status_code == 403
    assert priya_client.post('/api/team/invite/', {'email': 'a2@orb.test', 'role': 'admin'}, format='json').status_code == 403

    # Last owner cannot be demoted or removed
    assert owner.patch(f'/api/team/members/{owner_id}/', {'role': 'agent'}, format='json').status_code == 400
    assert owner.delete(f'/api/team/members/{owner_id}/').status_code == 400

    # Assign a ticket to Priya, then remove Priya -> ticket must become unassigned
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

    # Revoke invite -> count drops to 0
    assert owner.delete(f'/api/team/invitations/{inv_id}/').status_code == 204
    assert owner.get('/api/dashboard/').data['pending_invites_count'] == 0

@pytest.mark.django_db
def test_audit_logs_password_reset_bulk_update_and_csv_export():
    anon = APIClient()
    owner_auth = _signup(anon, 'Owner', 'sec@orb.test', 'SecOrg')
    owner = _auth_client(owner_auth['access'])
    other_auth = _signup(anon, 'Other', 'other@other.test', 'OtherOrg')
    other = _auth_client(other_auth['access'])

    # Update org branding & plan tier -> creates audit log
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

    # Create tickets and test bulk_update org isolation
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
    assert bulk.data['updated'] == 1  # Only Org A ticket updated!
    assert Ticket.objects.get(id=t1).status == 'resolved'
    assert Ticket.objects.get(id=t_other).status == 'open'

    # Export CSV includes only Org A ticket
    csv_res = owner.get('/api/tickets/export_csv/')
    assert csv_res.status_code == 200
    assert 'text/csv' in csv_res['Content-Type']
    csv_text = csv_res.content.decode('utf-8')
    assert 'T1' in csv_text
    assert 'Other Secret' not in csv_text

    # Password reset flow (DEBUG returns uid + token)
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

    # New password works for login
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

    # Public portal info loads without auth
    info = anon.get(f'/api/public/portal/{slug}/')
    assert info.status_code == 200
    assert info.data['name'] == 'PortalOrg'

    # Customer submits a ticket on the public portal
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

    # Inbound email webhook creates a ticket automatically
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

    # Create a trigger rule: subject contains "refund" -> urgent + billing tag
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

    # Creating a matching ticket automatically fires the trigger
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

    # Create a 1-click Macro and apply it to the ticket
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

    # WhatsApp omnichannel webhook creates ticket with channel=whatsapp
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

    # Public 1-click CSAT submission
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