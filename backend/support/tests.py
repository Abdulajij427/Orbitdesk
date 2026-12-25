import pytest
from rest_framework.test import APIClient
from .models import Ticket

@pytest.mark.django_db
def test_signup_create_ticket_and_tenant_boundary():
    client = APIClient()
    response = client.post('/api/auth/signup/', {'name':'Ada','email':'ada@example.com','password':'a-safe-password','organization':'Acme'}, format='json')
    assert response.status_code == 201
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {response.data['access']}")
    response = client.post('/api/tickets/', {'subject':'Billing issue','requester_name':'Pat','requester_email':'pat@example.com','priority':'high'}, format='json')
    assert response.status_code == 201 and Ticket.objects.count() == 1
    assert client.get('/api/dashboard/').data['open_tickets'] == 1
