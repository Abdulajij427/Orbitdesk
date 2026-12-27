from django.contrib.auth import get_user_model
from django.utils.text import slugify
from rest_framework import serializers

from .models import (
    AIReplyLog,
    ActionConnector,
    ActionDelivery,
    AuditLog,
    KnowledgeArticle,
    Macro,
    Membership,
    Message,
    MessageAttachment,
    Organization,
    ProposedAction,
    TeamInvitation,
    Ticket,
    TriggerRule,
)

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name']


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        fields = [
            'id',
            'name',
            'slug',
            'timezone',
            'ai_reply_limit',
            'brand_color',
            'plan_tier',
            'auto_resolve_enabled',
            'auto_resolve_threshold',
            'ai_actions_enabled',
            'ai_action_require_approval',
            'ai_action_max_auto_amount',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError('Workspace name cannot be empty.')
        return cleaned

    def validate_slug(self, value):
        cleaned = slugify(value)
        if not cleaned:
            raise serializers.ValidationError('Enter a valid workspace URL slug.')
        qs = Organization.objects.filter(slug=cleaned)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('This workspace URL is already taken.')
        return cleaned


class AgentSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    membership_id = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'role', 'membership_id']

    def get_name(self, obj):
        full = f'{obj.first_name} {obj.last_name}'.strip()
        return full or obj.username or obj.email

    def _membership(self, obj):
        org = self.context.get('organization')
        if not org:
            return None
        return obj.memberships.filter(organization=org).first()

    def get_role(self, obj):
        membership = self._membership(obj)
        return membership.role if membership else Membership.ROLE_AGENT

    def get_membership_id(self, obj):
        membership = self._membership(obj)
        return membership.id if membership else None


class TeamInvitationSerializer(serializers.ModelSerializer):
    invited_by_name = serializers.SerializerMethodField()

    class Meta:
        model = TeamInvitation
        fields = ['id', 'name', 'email', 'role', 'token', 'status', 'invited_by_name', 'created_at']
        read_only_fields = fields

    def get_invited_by_name(self, obj):
        if not obj.invited_by:
            return None
        full = f'{obj.invited_by.first_name} {obj.invited_by.last_name}'.strip()
        return full or obj.invited_by.username or obj.invited_by.email


class TeamInviteCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160, required=False, allow_blank=True)
    email = serializers.EmailField()
    role = serializers.ChoiceField(
        choices=[Membership.ROLE_AGENT, Membership.ROLE_ADMIN],
        default=Membership.ROLE_AGENT,
    )
    password = serializers.CharField(write_only=True, min_length=8, required=False, allow_blank=True)


class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    organization = serializers.CharField(max_length=160)

    def validate_email(self, value):
        if User.objects.filter(email=value.lower()).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value.lower()

    def create(self, validated_data):
        name_parts = validated_data['name'].strip().split(' ', 1)
        first_name = name_parts[0]
        last_name = name_parts[1] if len(name_parts) > 1 else ''
        email = validated_data['email'].lower()

        user = User.objects.create_user(
            username=email,
            email=email,
            password=validated_data['password'],
            first_name=first_name,
            last_name=last_name,
        )

        base_slug = slugify(validated_data['organization']) or 'workspace'
        slug = base_slug
        counter = 1
        while Organization.objects.filter(slug=slug).exists():
            counter += 1
            slug = f'{base_slug}-{counter}'

        org = Organization.objects.create(name=validated_data['organization'].strip(), slug=slug)
        Membership.objects.create(organization=org, user=user, role=Membership.ROLE_OWNER)
        return user


class MessageAttachmentSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()

    class Meta:
        model = MessageAttachment
        fields = ['id', 'filename', 'content_type', 'file_size', 'url', 'uploaded_at']
        read_only_fields = fields

    def get_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(obj.file.url) if request else obj.file.url


class MessageSerializer(serializers.ModelSerializer):
    author_name = serializers.SerializerMethodField()
    attachments = MessageAttachmentSerializer(many=True, read_only=True)

    class Meta:
        model = Message
        fields = [
            'id',
            'author',
            'author_name',
            'body',
            'is_internal',
            'direction',
            'channel',
            'external_message_id',
            'delivery_status',
            'attachments',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'author',
            'author_name',
            'direction',
            'channel',
            'external_message_id',
            'delivery_status',
            'attachments',
            'created_at',
        ]

    def get_author_name(self, obj):
        if obj.author:
            full = f'{obj.author.first_name} {obj.author.last_name}'.strip()
            return full or obj.author.username or obj.author.email
        return obj.ticket.requester_name


class TicketSerializer(serializers.ModelSerializer):
    assignee_name = serializers.SerializerMethodField()
    messages = MessageSerializer(many=True, read_only=True)

    class Meta:
        model = Ticket
        fields = [
            'id',
            'reference_code',
            'external_thread_id',
            'subject',
            'requester_name',
            'requester_email',
            'status',
            'priority',
            'assignee',
            'assignee_name',
            'tags',
            'channel',
            'ai_resolved',
            'csat_rating',
            'csat_comment',
            'created_at',
            'updated_at',
            'messages',
        ]
        read_only_fields = [
            'id',
            'reference_code',
            'external_thread_id',
            'ai_resolved',
            'csat_rating',
            'csat_comment',
            'created_at',
            'updated_at',
            'messages',
            'assignee_name',
        ]

    def get_assignee_name(self, obj):
        if not obj.assignee:
            return None
        full = f'{obj.assignee.first_name} {obj.assignee.last_name}'.strip()
        return full or obj.assignee.username or obj.assignee.email


class ArticleSerializer(serializers.ModelSerializer):
    file_url = serializers.SerializerMethodField()

    class Meta:
        model = KnowledgeArticle
        fields = [
            'id',
            'title',
            'body',
            'file_url',
            'source_type',
            'status',
            'chunk_count',
            'error_message',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'file_url',
            'source_type',
            'status',
            'chunk_count',
            'error_message',
            'created_at',
            'updated_at',
        ]

    def get_file_url(self, obj):
        if not obj.file:
            return None
        request = self.context.get('request')
        return request.build_absolute_uri(obj.file.url) if request else obj.file.url


class AIReplyLogSerializer(serializers.ModelSerializer):
    class Meta:
        model = AIReplyLog
        fields = [
            'id',
            'ticket',
            'draft',
            'citations',
            'confidence',
            'model',
            'source_mode',
            'rating',
            'feedback_note',
            'created_at',
        ]
        read_only_fields = fields


class AuditLogSerializer(serializers.ModelSerializer):
    actor_name = serializers.SerializerMethodField()

    class Meta:
        model = AuditLog
        fields = ['id', 'action', 'target', 'metadata', 'actor_name', 'created_at']
        read_only_fields = fields

    def get_actor_name(self, obj):
        if not obj.actor:
            return 'System'
        full = f'{obj.actor.first_name} {obj.actor.last_name}'.strip()
        return full or obj.actor.username or obj.actor.email


class MacroSerializer(serializers.ModelSerializer):
    class Meta:
        model = Macro
        fields = ['id', 'name', 'body', 'set_status', 'set_priority', 'add_tag', 'is_active', 'created_at']
        read_only_fields = ['id', 'created_at']


class TriggerRuleSerializer(serializers.ModelSerializer):
    action_assign_to_name = serializers.SerializerMethodField()

    class Meta:
        model = TriggerRule
        fields = [
            'id',
            'name',
            'is_active',
            'condition_field',
            'condition_operator',
            'condition_value',
            'action_set_status',
            'action_set_priority',
            'action_add_tag',
            'action_assign_to',
            'action_assign_to_name',
            'execution_count',
            'created_at',
        ]
        read_only_fields = ['id', 'action_assign_to_name', 'execution_count', 'created_at']

    def get_action_assign_to_name(self, obj):
        if not obj.action_assign_to:
            return None
        full = f'{obj.action_assign_to.first_name} {obj.action_assign_to.last_name}'.strip()
        return full or obj.action_assign_to.username or obj.action_assign_to.email


class ProposedActionSerializer(serializers.ModelSerializer):
    ticket_subject = serializers.CharField(source='ticket.subject', read_only=True)
    ticket_reference = serializers.CharField(source='ticket.reference_code', read_only=True)
    requester_name = serializers.CharField(source='ticket.requester_name', read_only=True)
    requester_email = serializers.CharField(source='ticket.requester_email', read_only=True)
    reviewed_by_name = serializers.SerializerMethodField()

    class Meta:
        model = ProposedAction
        fields = [
            'id',
            'ticket',
            'ticket_subject',
            'ticket_reference',
            'requester_name',
            'requester_email',
            'action_type',
            'title',
            'rationale',
            'payload',
            'amount',
            'confidence',
            'risk_level',
            'status',
            'guardrail_reason',
            'execution_result',
            'reviewed_by',
            'reviewed_by_name',
            'reviewed_at',
            'review_note',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'ticket_subject',
            'ticket_reference',
            'requester_name',
            'requester_email',
            'risk_level',
            'status',
            'guardrail_reason',
            'execution_result',
            'reviewed_by',
            'reviewed_by_name',
            'reviewed_at',
            'review_note',
            'created_at',
            'updated_at',
        ]

    def get_reviewed_by_name(self, obj):
        if not obj.reviewed_by:
            return None
        full = f'{obj.reviewed_by.first_name} {obj.reviewed_by.last_name}'.strip()
        return full or obj.reviewed_by.username or obj.reviewed_by.email


class ActionConnectorSerializer(serializers.ModelSerializer):
    signing_secret_preview = serializers.SerializerMethodField()

    class Meta:
        model = ActionConnector
        fields = [
            'id',
            'name',
            'connector_type',
            'endpoint_url',
            'signing_secret_preview',
            'event_types',
            'is_active',
            'last_status_code',
            'last_triggered_at',
            'created_at',
        ]
        read_only_fields = ['id', 'signing_secret_preview', 'last_status_code', 'last_triggered_at', 'created_at']

    def get_signing_secret_preview(self, obj):
        s = obj.signing_secret or ''
        return f'{s[:10]}...{s[-4:]}' if len(s) > 14 else '***'


class ActionDeliverySerializer(serializers.ModelSerializer):
    connector_name = serializers.CharField(source='connector.name', read_only=True)

    class Meta:
        model = ActionDelivery
        fields = [
            'id',
            'connector',
            'connector_name',
            'proposed_action',
            'idempotency_key',
            'request_payload',
            'response_status',
            'response_body',
            'success',
            'created_at',
        ]
        read_only_fields = fields