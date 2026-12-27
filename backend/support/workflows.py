from .models import AuditLog, Message, TriggerRule


def _matches_rule(rule: TriggerRule, ticket, initial_body: str = '') -> bool:
    field_map = {
        TriggerRule.FIELD_SUBJECT: ticket.subject or '',
        TriggerRule.FIELD_BODY: initial_body or '',
        TriggerRule.FIELD_EMAIL: ticket.requester_email or '',
        TriggerRule.FIELD_PRIORITY: ticket.priority or '',
    }
    haystack = field_map.get(rule.condition_field, '').strip().lower()
    needle = (rule.condition_value or '').strip().lower()
    if not needle:
        return False
    if rule.condition_operator == TriggerRule.OP_EQUALS:
        return haystack == needle
    return needle in haystack


def run_triggers_for_ticket(ticket, initial_body: str = '') -> list[str]:
    """Evaluate active org TriggerRules against a newly created ticket."""
    rules = TriggerRule.objects.select_related('action_assign_to').filter(
        organization=ticket.organization,
        is_active=True,
    )
    matched_names: list[str] = []
    tags = list(ticket.tags or [])
    changed = False

    for rule in rules:
        if not _matches_rule(rule, ticket, initial_body=initial_body):
            continue

        if rule.action_set_status:
            ticket.status = rule.action_set_status
            changed = True
        if rule.action_set_priority:
            ticket.priority = rule.action_set_priority
            changed = True
        if rule.action_assign_to_id:
            ticket.assignee = rule.action_assign_to
            changed = True
        if rule.action_add_tag:
            tag = rule.action_add_tag.strip().lower()
            if tag and tag not in tags:
                tags.append(tag)
                ticket.tags = tags
                changed = True

        rule.execution_count += 1
        rule.save(update_fields=['execution_count'])
        matched_names.append(rule.name)

    if changed:
        ticket.save(update_fields=['status', 'priority', 'assignee', 'tags', 'updated_at'])

    if matched_names:
        AuditLog.objects.create(
            organization=ticket.organization,
            actor=None,
            action='workflow.triggers_fired',
            target=ticket.subject,
            metadata={'rules': matched_names},
        )

    return matched_names


def apply_macro_to_ticket(ticket, macro, user):
    """Apply a Macro: post reply message and apply status/priority/tag updates."""
    msg = Message.objects.create(
        ticket=ticket,
        author=user,
        body=macro.body,
        is_internal=False,
    )
    update_fields = ['updated_at']

    if macro.set_status:
        ticket.status = macro.set_status
        update_fields.append('status')
    if macro.set_priority:
        ticket.priority = macro.set_priority
        update_fields.append('priority')
    if macro.add_tag:
        tags = list(ticket.tags or [])
        tag = macro.add_tag.strip().lower()
        if tag and tag not in tags:
            tags.append(tag)
            ticket.tags = tags
            update_fields.append('tags')

    ticket.save(update_fields=update_fields)
    AuditLog.objects.create(
        organization=ticket.organization,
        actor=user,
        action='workflow.macro_applied',
        target=ticket.subject,
        metadata={'macro': macro.name},
    )
    return ticket, msg