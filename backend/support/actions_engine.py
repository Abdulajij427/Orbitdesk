import re
from django.utils import timezone

from .connectors import dispatch_action_webhooks
from .models import AuditLog, Message, ProposedAction, Ticket

from .async_tasks import run_async

HIGH_RISK_TYPES = {
    ProposedAction.TYPE_CANCEL,
    ProposedAction.TYPE_ACCOUNT_UPDATE,
}

FINANCIAL_TYPES = {
    ProposedAction.TYPE_REFUND,
    ProposedAction.TYPE_CREDIT,
}


def compute_risk_level(action_type, amount=None, max_auto_amount=50.0):
    if action_type in HIGH_RISK_TYPES:
        return ProposedAction.RISK_HIGH
    if action_type in FINANCIAL_TYPES:
        if amount is not None and amount > max_auto_amount:
            return ProposedAction.RISK_HIGH
        return ProposedAction.RISK_MEDIUM
    return ProposedAction.RISK_LOW


def evaluate_guardrails(org, action_type, risk_level, confidence, amount=None):
    if not org.ai_actions_enabled:
        return False, 'Workspace AI Action Engine is paused; manual review required.'

    if org.ai_action_require_approval:
        return False, 'Human-in-the-loop approval mode is enabled for this workspace.'

    if risk_level == ProposedAction.RISK_HIGH:
        return False, 'High-risk action always requires explicit human approval.'

    max_amt = org.ai_action_max_auto_amount if org.ai_action_max_auto_amount is not None else 50.0
    if action_type in FINANCIAL_TYPES and amount is not None and amount > max_amt:
        return False, f'Amount ${amount:.2f} exceeds auto-approval cap (${max_amt:.2f}).'

    threshold = org.auto_resolve_threshold or 0.85
    if confidence < threshold:
        return False, f'Confidence {confidence:.0%} is below auto-execution threshold ({threshold:.0%}).'

    return True, f'Passed all guardrails (confidence {confidence:.0%}, risk: {risk_level}).'


def execute_proposed_action(proposed_action, actor=None):
    ticket = proposed_action.ticket
    org = proposed_action.organization
    action_type = proposed_action.action_type
    amount = proposed_action.amount
    now_iso = timezone.now().isoformat()

    tags = list(ticket.tags or [])
    result = {'executed_at': now_iso, 'action_type': action_type}

    if action_type == ProposedAction.TYPE_ESCALATE:
        target_priority = (proposed_action.payload or {}).get('target_priority') or Ticket.PRIORITY_URGENT
        ticket.priority = target_priority
        if 'escalated' not in tags:
            tags.append('escalated')
        ticket.tags = tags
        ticket.save(update_fields=['priority', 'tags', 'updated_at'])
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body=f'[Action Executed] Ticket priority escalated to {target_priority.upper()}.',
            is_internal=True,
            direction=Message.DIR_INTERNAL,
            channel='api',
        )
        result['summary'] = f'Priority updated to {target_priority}'

    elif action_type == ProposedAction.TYPE_RESOLVE:
        ticket.status = Ticket.STATUS_RESOLVED
        if 'action-resolved' not in tags:
            tags.append('action-resolved')
        ticket.tags = tags
        ticket.save(update_fields=['status', 'tags', 'updated_at'])
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body='[Action Executed] Ticket marked resolved via OrbitDesk Action Engine.',
            is_internal=True,
            direction=Message.DIR_INTERNAL,
            channel='api',
        )
        result['summary'] = 'Ticket marked resolved'

    elif action_type in (ProposedAction.TYPE_REFUND, ProposedAction.TYPE_CREDIT):
        label = 'Refund' if action_type == ProposedAction.TYPE_REFUND else 'Account credit'
        amt_str = f'${amount:.2f}' if amount is not None else 'approved amount'
        tag = 'refund-approved' if action_type == ProposedAction.TYPE_REFUND else 'credit-approved'
        if tag not in tags:
            tags.append(tag)
        ticket.tags = tags
        ticket.save(update_fields=['tags', 'updated_at'])
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body=f'Hi {ticket.requester_name},\n\nWe have approved your {label.lower()} of {amt_str}. You will see it reflected on your account shortly.',
            is_internal=False,
            direction=Message.DIR_OUTBOUND,
            channel=ticket.channel,
        )
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body=f'[Guardrail Action Executed] {label} ({amt_str}) approved and logged.',
            is_internal=True,
            direction=Message.DIR_INTERNAL,
            channel='api',
        )
        result['summary'] = f'{label} of {amt_str} processed'

    elif action_type == ProposedAction.TYPE_CANCEL:
        if 'cancellation-approved' not in tags:
            tags.append('cancellation-approved')
        ticket.tags = tags
        ticket.status = Ticket.STATUS_RESOLVED
        ticket.save(update_fields=['tags', 'status', 'updated_at'])
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body=f'Hi {ticket.requester_name},\n\nYour subscription cancellation request has been processed and confirmed.',
            is_internal=False,
            direction=Message.DIR_OUTBOUND,
            channel=ticket.channel,
        )
        result['summary'] = 'Subscription cancellation confirmed'

    else:
        if 'account-updated' not in tags:
            tags.append('account-updated')
        ticket.tags = tags
        ticket.save(update_fields=['tags', 'updated_at'])
        Message.objects.create(
            ticket=ticket,
            author=actor,
            body='[Action Executed] Account update approved by support team.',
            is_internal=True,
            direction=Message.DIR_INTERNAL,
            channel='api',
        )
        result['summary'] = 'Account update approved'

    # v5.0: Dispatch real HMAC-signed external connector webhooks
    # v5.0: Dispatch real HMAC-signed external connector webhooks off-thread in prod
    deliveries = run_async(dispatch_action_webhooks, proposed_action)
    if deliveries is None:
        result['webhooks_queued'] = True
    else:
        result['webhooks_triggered'] = len(deliveries)
        result['webhooks_succeeded'] = sum(1 for d in deliveries if d.success)

    proposed_action.execution_result = result
    proposed_action.save(update_fields=['execution_result', 'updated_at'])

    AuditLog.objects.create(
        organization=org,
        actor=actor,
        action=f'action.{proposed_action.status}',
        target=proposed_action.title,
        metadata={
            'ticket_id': str(ticket.id),
            'action_type': action_type,
            'amount': amount,
            'risk_level': proposed_action.risk_level,
            'webhooks_queued': result.get('webhooks_queued', False),
            'webhooks_triggered': result.get('webhooks_triggered', 0),
            'webhooks_succeeded': result.get('webhooks_succeeded', 0),
        },
    )
    return result


def propose_action(
    ticket,
    action_type,
    title,
    rationale='',
    payload=None,
    amount=None,
    confidence=0.80,
):
    org = ticket.organization
    max_amt = org.ai_action_max_auto_amount if org.ai_action_max_auto_amount is not None else 50.0
    risk_level = compute_risk_level(action_type, amount=amount, max_auto_amount=max_amt)
    can_auto, reason = evaluate_guardrails(org, action_type, risk_level, confidence, amount=amount)

    pa = ProposedAction.objects.create(
        organization=org,
        ticket=ticket,
        action_type=action_type,
        title=title[:200],
        rationale=rationale,
        payload=payload or {},
        amount=amount,
        confidence=confidence,
        risk_level=risk_level,
        status=ProposedAction.STATUS_AUTO_EXECUTED if can_auto else ProposedAction.STATUS_PENDING,
        guardrail_reason=reason,
    )

    if can_auto:
        execute_proposed_action(pa, actor=None)
    else:
        AuditLog.objects.create(
            organization=org,
            actor=None,
            action='action.proposed',
            target=pa.title,
            metadata={
                'ticket_id': str(ticket.id),
                'risk_level': risk_level,
                'reason': reason,
            },
        )
    return pa


def _extract_amount(text):
    match = re.search(r'(?:\$|usd\s*)(\d+(?:\.\d{1,2})?)', text, flags=re.IGNORECASE)
    if match:
        try:
            return float(match.group(1))
        except ValueError:
            return None
    return None


def detect_and_propose_actions(ticket):
    messages_text = ' '.join(m.body for m in ticket.messages.filter(is_internal=False))
    combined = f'{ticket.subject} {messages_text}'.strip()
    lower = combined.lower()
    created = []

    if 'refund' in lower:
        amount = _extract_amount(combined)
        amt_label = f'${amount:.2f}' if amount is not None else 'unspecified amount'
        created.append(
            propose_action(
                ticket=ticket,
                action_type=ProposedAction.TYPE_REFUND,
                title=f'Issue refund ({amt_label}) for {ticket.requester_name}',
                rationale='Customer message explicitly mentions a refund request.',
                payload={'reason': 'Customer requested refund'},
                amount=amount,
                confidence=0.88 if amount is not None else 0.72,
            )
        )

    if 'credit' in lower and 'refund' not in lower:
        amount = _extract_amount(combined)
        amt_label = f'${amount:.2f}' if amount is not None else 'unspecified amount'
        created.append(
            propose_action(
                ticket=ticket,
                action_type=ProposedAction.TYPE_CREDIT,
                title=f'Apply account credit ({amt_label}) for {ticket.requester_name}',
                rationale='Customer requested account/billing credit.',
                payload={'reason': 'Billing credit request'},
                amount=amount,
                confidence=0.82,
            )
        )

    if 'cancel' in lower and ('subscription' in lower or 'plan' in lower or 'account' in lower):
        created.append(
            propose_action(
                ticket=ticket,
                action_type=ProposedAction.TYPE_CANCEL,
                title=f'Cancel subscription for {ticket.requester_email}',
                rationale='Detected subscription cancellation intent; flagged as high-risk.',
                payload={'target_email': ticket.requester_email},
                confidence=0.90,
            )
        )

    if any(k in lower for k in ('outage', 'down', 'urgent', 'lawsuit', 'chargeback', 'fraud')):
        created.append(
            propose_action(
                ticket=ticket,
                action_type=ProposedAction.TYPE_ESCALATE,
                title='Escalate ticket priority to URGENT',
                rationale='Detected critical severity keywords in ticket thread.',
                payload={'target_priority': Ticket.PRIORITY_URGENT},
                confidence=0.91,
            )
        )

    return created