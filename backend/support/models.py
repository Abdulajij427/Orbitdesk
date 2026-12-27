import secrets
import uuid
from django.conf import settings
from django.db import models


def _default_webhook_secret():
    return f'whsec_{secrets.token_hex(16)}'


class Organization(models.Model):
    PLAN_FREE = 'free'
    PLAN_PRO = 'pro'
    PLAN_ENTERPRISE = 'enterprise'
    PLAN_CHOICES = [
        (PLAN_FREE, 'Free'),
        (PLAN_PRO, 'Pro'),
        (PLAN_ENTERPRISE, 'Enterprise'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    timezone = models.CharField(max_length=64, default='Asia/Kolkata')
    ai_reply_limit = models.PositiveIntegerField(default=1000)
    brand_color = models.CharField(max_length=20, default='#7c3aed')
    plan_tier = models.CharField(max_length=20, choices=PLAN_CHOICES, default=PLAN_PRO)
    auto_resolve_enabled = models.BooleanField(default=True)
    auto_resolve_threshold = models.FloatField(default=0.85)
    # v4.0 AI Action Engine Guardrails
    ai_actions_enabled = models.BooleanField(default=True)
    ai_action_require_approval = models.BooleanField(default=True)
    ai_action_max_auto_amount = models.FloatField(default=50.0)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Membership(models.Model):
    ROLE_OWNER = 'owner'
    ROLE_ADMIN = 'admin'
    ROLE_AGENT = 'agent'
    ROLE_CHOICES = [
        (ROLE_OWNER, 'Owner'),
        (ROLE_ADMIN, 'Admin'),
        (ROLE_AGENT, 'Agent'),
    ]

    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    role = models.CharField(max_length=20, choices=ROLE_CHOICES, default=ROLE_AGENT)

    class Meta:
        unique_together = ('organization', 'user')

    def __str__(self):
        return f'{self.user} @ {self.organization} ({self.role})'


class TeamInvitation(models.Model):
    STATUS_PENDING = 'pending'
    STATUS_ACCEPTED = 'accepted'
    STATUS_REVOKED = 'revoked'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending'),
        (STATUS_ACCEPTED, 'Accepted'),
        (STATUS_REVOKED, 'Revoked'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='invitations')
    name = models.CharField(max_length=160, blank=True, default='')
    email = models.EmailField()
    role = models.CharField(
        max_length=20,
        choices=[(Membership.ROLE_ADMIN, 'Admin'), (Membership.ROLE_AGENT, 'Agent')],
        default=Membership.ROLE_AGENT,
    )
    token = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    invited_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='sent_invitations',
    )
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.email} -> {self.organization} ({self.status})'


class Ticket(models.Model):
    STATUS_OPEN = 'open'
    STATUS_PENDING = 'pending'
    STATUS_RESOLVED = 'resolved'
    STATUS_CLOSED = 'closed'
    STATUS_CHOICES = [
        (STATUS_OPEN, 'Open'),
        (STATUS_PENDING, 'Pending'),
        (STATUS_RESOLVED, 'Resolved'),
        (STATUS_CLOSED, 'Closed'),
    ]

    PRIORITY_LOW = 'low'
    PRIORITY_MEDIUM = 'medium'
    PRIORITY_HIGH = 'high'
    PRIORITY_URGENT = 'urgent'
    PRIORITY_CHOICES = [
        (PRIORITY_LOW, 'Low'),
        (PRIORITY_MEDIUM, 'Medium'),
        (PRIORITY_HIGH, 'High'),
        (PRIORITY_URGENT, 'Urgent'),
    ]

    CHANNEL_CHOICES = [
        ('api', 'API / Manual'),
        ('portal', 'Web Portal'),
        ('email', 'Email'),
        ('widget', 'Live Chat Widget'),
        ('whatsapp', 'WhatsApp'),
    ]

    CSAT_GOOD = 'good'
    CSAT_BAD = 'bad'
    CSAT_CHOICES = [
        (CSAT_GOOD, 'Good'),
        (CSAT_BAD, 'Bad'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='tickets')
    reference_code = models.CharField(max_length=20, blank=True, default='', db_index=True)
    external_thread_id = models.CharField(max_length=255, blank=True, default='', db_index=True)
    subject = models.CharField(max_length=240)
    requester_name = models.CharField(max_length=160)
    requester_email = models.EmailField()
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_OPEN)
    priority = models.CharField(max_length=20, choices=PRIORITY_CHOICES, default=PRIORITY_MEDIUM)
    assignee = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='assigned_tickets',
    )
    tags = models.JSONField(default=list, blank=True)
    channel = models.CharField(max_length=20, choices=CHANNEL_CHOICES, default='api')
    ai_resolved = models.BooleanField(default=False)
    csat_rating = models.CharField(max_length=10, choices=CSAT_CHOICES, null=True, blank=True)
    csat_comment = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']

    def save(self, *args, **kwargs):
        if not self.reference_code:
            self.reference_code = f'OD-{str(self.id)[:8].upper()}'
        super().save(*args, **kwargs)

    def __str__(self):
        return f'[{self.reference_code}] {self.subject}'


class Message(models.Model):
    DIR_INBOUND = 'inbound'
    DIR_OUTBOUND = 'outbound'
    DIR_INTERNAL = 'internal'
    DIR_CHOICES = [
        (DIR_INBOUND, 'Inbound'),
        (DIR_OUTBOUND, 'Outbound'),
        (DIR_INTERNAL, 'Internal'),
    ]

    DELIVERY_PENDING = 'pending'
    DELIVERY_SENT = 'sent'
    DELIVERY_DELIVERED = 'delivered'
    DELIVERY_FAILED = 'failed'
    DELIVERY_CHOICES = [
        (DELIVERY_PENDING, 'Pending'),
        (DELIVERY_SENT, 'Sent'),
        (DELIVERY_DELIVERED, 'Delivered'),
        (DELIVERY_FAILED, 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='messages')
    author = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='ticket_messages',
    )
    body = models.TextField()
    is_internal = models.BooleanField(default=False)
    direction = models.CharField(max_length=12, choices=DIR_CHOICES, default=DIR_OUTBOUND)
    channel = models.CharField(max_length=20, choices=Ticket.CHANNEL_CHOICES, default='api')
    external_message_id = models.CharField(max_length=255, blank=True, default='', db_index=True)
    delivery_status = models.CharField(max_length=16, choices=DELIVERY_CHOICES, default=DELIVERY_SENT)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at']


class MessageAttachment(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    message = models.ForeignKey(Message, on_delete=models.CASCADE, related_name='attachments')
    file = models.FileField(upload_to='ticket_attachments/')
    filename = models.CharField(max_length=240)
    content_type = models.CharField(max_length=120, blank=True, default='')
    file_size = models.PositiveIntegerField(default=0)
    uploaded_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['uploaded_at']

    def __str__(self):
        return self.filename


class KnowledgeArticle(models.Model):
    SOURCE_TEXT = 'text'
    SOURCE_PDF = 'pdf'
    SOURCE_DOCX = 'docx'
    SOURCE_TXT = 'txt'
    SOURCE_CHOICES = [
        (SOURCE_TEXT, 'Text'),
        (SOURCE_PDF, 'PDF'),
        (SOURCE_DOCX, 'DOCX'),
        (SOURCE_TXT, 'TXT'),
    ]

    STATUS_PROCESSING = 'processing'
    STATUS_INDEXED = 'indexed'
    STATUS_FAILED = 'failed'
    STATUS_CHOICES = [
        (STATUS_PROCESSING, 'Processing'),
        (STATUS_INDEXED, 'Indexed'),
        (STATUS_FAILED, 'Failed'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='articles')
    title = models.CharField(max_length=240)
    body = models.TextField(blank=True, default='')
    file = models.FileField(upload_to='knowledge/', null=True, blank=True)
    source_type = models.CharField(max_length=16, choices=SOURCE_CHOICES, default=SOURCE_TEXT)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_INDEXED)
    chunk_count = models.PositiveIntegerField(default=0)
    error_message = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at']

    def __str__(self):
        return self.title


class KnowledgeChunk(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='knowledge_chunks')
    article = models.ForeignKey(KnowledgeArticle, on_delete=models.CASCADE, related_name='chunks')
    chunk_index = models.PositiveIntegerField(default=0)
    content = models.TextField()
    embedding = models.JSONField(default=list, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['article_id', 'chunk_index']


class AIReplyLog(models.Model):
    RATING_UP = 'up'
    RATING_DOWN = 'down'
    RATING_CHOICES = [
        (RATING_UP, 'Helpful'),
        (RATING_DOWN, 'Needs work'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='ai_reply_logs')
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='ai_reply_logs')
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='ai_reply_logs',
    )
    draft = models.TextField()
    citations = models.JSONField(default=list, blank=True)
    confidence = models.FloatField(default=0.0)
    model = models.CharField(max_length=80, blank=True, default='')
    source_mode = models.CharField(max_length=20, default='fallback')
    rating = models.CharField(max_length=10, choices=RATING_CHOICES, null=True, blank=True)
    feedback_note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']


class AuditLog(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='audit_logs')
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='audit_logs',
    )
    action = models.CharField(max_length=80)
    target = models.CharField(max_length=160, blank=True, default='')
    metadata = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.action} ({self.organization})'


class Macro(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='macros')
    name = models.CharField(max_length=120)
    body = models.TextField()
    set_status = models.CharField(max_length=20, choices=Ticket.STATUS_CHOICES, blank=True, default='')
    set_priority = models.CharField(max_length=20, choices=Ticket.PRIORITY_CHOICES, blank=True, default='')
    add_tag = models.CharField(max_length=40, blank=True, default='')
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['name']

    def __str__(self):
        return f'{self.name} ({self.organization})'


class TriggerRule(models.Model):
    FIELD_SUBJECT = 'subject'
    FIELD_BODY = 'body'
    FIELD_EMAIL = 'requester_email'
    FIELD_PRIORITY = 'priority'
    FIELD_CHOICES = [
        (FIELD_SUBJECT, 'Subject'),
        (FIELD_BODY, 'Message body'),
        (FIELD_EMAIL, 'Customer email'),
        (FIELD_PRIORITY, 'Priority'),
    ]

    OP_CONTAINS = 'contains'
    OP_EQUALS = 'equals'
    OP_CHOICES = [
        (OP_CONTAINS, 'Contains'),
        (OP_EQUALS, 'Equals'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='triggers')
    name = models.CharField(max_length=140)
    is_active = models.BooleanField(default=True)
    condition_field = models.CharField(max_length=24, choices=FIELD_CHOICES, default=FIELD_SUBJECT)
    condition_operator = models.CharField(max_length=16, choices=OP_CHOICES, default=OP_CONTAINS)
    condition_value = models.CharField(max_length=160)
    action_set_status = models.CharField(max_length=20, choices=Ticket.STATUS_CHOICES, blank=True, default='')
    action_set_priority = models.CharField(max_length=20, choices=Ticket.PRIORITY_CHOICES, blank=True, default='')
    action_add_tag = models.CharField(max_length=40, blank=True, default='')
    action_assign_to = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='trigger_rules',
    )
    execution_count = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.organization})'


class ProposedAction(models.Model):
    TYPE_REFUND = 'refund'
    TYPE_CREDIT = 'credit'
    TYPE_ACCOUNT_UPDATE = 'account_update'
    TYPE_ESCALATE = 'priority_escalation'
    TYPE_RESOLVE = 'ticket_resolve'
    TYPE_CANCEL = 'subscription_cancel'
    TYPE_CHOICES = [
        (TYPE_REFUND, 'Issue Refund'),
        (TYPE_CREDIT, 'Apply Account Credit'),
        (TYPE_ACCOUNT_UPDATE, 'Update Account Details'),
        (TYPE_ESCALATE, 'Escalate Priority'),
        (TYPE_RESOLVE, 'Resolve Ticket'),
        (TYPE_CANCEL, 'Cancel Subscription'),
    ]

    STATUS_PENDING = 'pending'
    STATUS_APPROVED = 'approved'
    STATUS_REJECTED = 'rejected'
    STATUS_AUTO_EXECUTED = 'auto_executed'
    STATUS_CHOICES = [
        (STATUS_PENDING, 'Pending Approval'),
        (STATUS_APPROVED, 'Approved & Executed'),
        (STATUS_REJECTED, 'Rejected'),
        (STATUS_AUTO_EXECUTED, 'Auto-Executed'),
    ]

    RISK_LOW = 'low'
    RISK_MEDIUM = 'medium'
    RISK_HIGH = 'high'
    RISK_CHOICES = [
        (RISK_LOW, 'Low Risk'),
        (RISK_MEDIUM, 'Medium Risk'),
        (RISK_HIGH, 'High Risk'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='proposed_actions')
    ticket = models.ForeignKey(Ticket, on_delete=models.CASCADE, related_name='proposed_actions')
    action_type = models.CharField(max_length=32, choices=TYPE_CHOICES)
    title = models.CharField(max_length=200)
    rationale = models.TextField(blank=True, default='')
    payload = models.JSONField(default=dict, blank=True)
    amount = models.FloatField(null=True, blank=True)
    confidence = models.FloatField(default=0.75)
    risk_level = models.CharField(max_length=12, choices=RISK_CHOICES, default=RISK_MEDIUM)
    status = models.CharField(max_length=20, choices=STATUS_CHOICES, default=STATUS_PENDING)
    guardrail_reason = models.TextField(blank=True, default='')
    execution_result = models.JSONField(default=dict, blank=True)
    reviewed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='reviewed_actions',
    )
    reviewed_at = models.DateTimeField(null=True, blank=True)
    review_note = models.TextField(blank=True, default='')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.title} [{self.status}]'


class ActionConnector(models.Model):
    TYPE_SLACK = 'slack'
    TYPE_STRIPE = 'stripe'
    TYPE_GENERIC = 'generic_webhook'
    TYPE_CHOICES = [
        (TYPE_SLACK, 'Slack Webhook'),
        (TYPE_STRIPE, 'Stripe Action Webhook'),
        (TYPE_GENERIC, 'Generic Signed Webhook'),
    ]

    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    organization = models.ForeignKey(Organization, on_delete=models.CASCADE, related_name='action_connectors')
    name = models.CharField(max_length=120)
    connector_type = models.CharField(max_length=24, choices=TYPE_CHOICES, default=TYPE_GENERIC)
    endpoint_url = models.URLField(max_length=500)
    signing_secret = models.CharField(max_length=128, default=_default_webhook_secret)
    event_types = models.JSONField(default=list, blank=True)
    is_active = models.BooleanField(default=True)
    last_status_code = models.IntegerField(null=True, blank=True)
    last_triggered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']

    def __str__(self):
        return f'{self.name} ({self.connector_type})'


class ActionDelivery(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    connector = models.ForeignKey(ActionConnector, on_delete=models.CASCADE, related_name='deliveries')
    proposed_action = models.ForeignKey(
        ProposedAction,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name='deliveries',
    )
    idempotency_key = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    request_payload = models.JSONField(default=dict, blank=True)
    response_status = models.IntegerField(null=True, blank=True)
    response_body = models.TextField(blank=True, default='')
    success = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']