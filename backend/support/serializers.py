from django.contrib.auth import get_user_model
from django.utils.text import slugify
from rest_framework import serializers

from .models import AIReplyLog, KnowledgeArticle, Membership, Message, Organization, Ticket

User = get_user_model()


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ['id', 'username', 'email', 'first_name', 'last_name']


class AgentSerializer(serializers.ModelSerializer):
    name = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'name', 'email', 'role']

    def get_name(self, obj):
        full = f'{obj.first_name} {obj.last_name}'.strip()
        return full or obj.username or obj.email

    def get_role(self, obj):
        org = self.context.get('organization')
        if not org:
            return Membership.ROLE_AGENT
        membership = obj.memberships.filter(organization=org).first()
        return membership.role if membership else Membership.ROLE_AGENT


class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, min_length=8)
    organization = serializers.CharField(max_length=160)

    def validate_email(self, value):
        if User.objects.filter(email=value).exists():
            raise serializers.ValidationError('A user with this email already exists.')
        return value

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

        org = Organization.objects.create(name=validated_data['organization'], slug=slug)
        Membership.objects.create(organization=org, user=user, role=Membership.ROLE_OWNER)
        return user


class MessageSerializer(serializers.ModelSerializer):
    author_name = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id', 'author', 'author_name', 'body', 'is_internal', 'created_at']
        read_only_fields = ['id', 'author', 'author_name', 'created_at']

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
            'subject',
            'requester_name',
            'requester_email',
            'status',
            'priority',
            'assignee',
            'assignee_name',
            'tags',
            'created_at',
            'updated_at',
            'messages',
        ]
        read_only_fields = ['id', 'created_at', 'updated_at', 'messages', 'assignee_name']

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
