import hashlib
import hmac
import json
import urllib.error
import urllib.request
from django.utils import timezone

from .models import ActionConnector, ActionDelivery


def sign_payload(secret: str, raw_body: bytes) -> str:
    digest = hmac.new(secret.encode('utf-8'), raw_body, hashlib.sha256).hexdigest()
    return f'sha256={digest}'


def format_connector_payload(connector: ActionConnector, event_name: str, data: dict) -> dict:
    if connector.connector_type == ActionConnector.TYPE_SLACK:
        title = data.get('title') or event_name
        ticket_ref = data.get('ticket_reference') or ''
        amount = data.get('amount')
        amt_text = f' (${float(amount):.2f})' if amount is not None else ''
        return {
            'text': f'*[OrbitDesk]* {title}{amt_text} — `{event_name}` {f"({ticket_ref})" if ticket_ref else ""}',
        }
    return {
        'event': event_name,
        'connector': connector.name,
        'timestamp': timezone.now().isoformat(),
        'data': data,
    }


def dispatch_to_connector(connector: ActionConnector, event_name: str, data: dict, proposed_action=None) -> ActionDelivery:
    payload = format_connector_payload(connector, event_name, data)
    raw_body = json.dumps(payload).encode('utf-8')
    delivery = ActionDelivery.objects.create(
        connector=connector,
        proposed_action=proposed_action,
        request_payload=payload,
    )

    signature = sign_payload(connector.signing_secret, raw_body)
    req = urllib.request.Request(
        connector.endpoint_url,
        data=raw_body,
        method='POST',
        headers={
            'Content-Type': 'application/json',
            'User-Agent': 'OrbitDesk-ActionEngine/5.0',
            'X-OrbitDesk-Event': event_name,
            'X-OrbitDesk-Signature': signature,
            'X-OrbitDesk-Idempotency-Key': str(delivery.idempotency_key),
        },
    )

    status_code = None
    response_body = ''
    success = False

    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            status_code = resp.status
            response_body = resp.read().decode('utf-8', errors='replace')[:1000]
            success = 200 <= status_code < 300
    except urllib.error.HTTPError as err:
        status_code = err.code
        response_body = err.read().decode('utf-8', errors='replace')[:1000]
        success = False
    except Exception as exc:
        response_body = str(exc)[:1000]
        success = False

    delivery.response_status = status_code
    delivery.response_body = response_body
    delivery.success = success
    delivery.save(update_fields=['response_status', 'response_body', 'success'])

    connector.last_status_code = status_code
    connector.last_triggered_at = timezone.now()
    connector.save(update_fields=['last_status_code', 'last_triggered_at'])
    return delivery


def dispatch_action_webhooks(proposed_action) -> list:
    org = proposed_action.organization
    connectors = ActionConnector.objects.filter(organization=org, is_active=True)
    event_name = f'action.{proposed_action.status}'
    data = {
        'action_id': str(proposed_action.id),
        'action_type': proposed_action.action_type,
        'title': proposed_action.title,
        'status': proposed_action.status,
        'risk_level': proposed_action.risk_level,
        'amount': proposed_action.amount,
        'confidence': proposed_action.confidence,
        'ticket_id': str(proposed_action.ticket_id),
        'ticket_reference': proposed_action.ticket.reference_code,
        'requester_email': proposed_action.ticket.requester_email,
    }
    deliveries = []
    for connector in connectors:
        allowed_events = connector.event_types or []
        if allowed_events and proposed_action.action_type not in allowed_events:
            continue
        deliveries.append(
            dispatch_to_connector(connector, event_name, data, proposed_action=proposed_action)
        )
    return deliveries