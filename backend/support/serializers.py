from django.contrib.auth.models import User
from django.utils.text import slugify
from rest_framework import serializers
from .models import Organization, Membership, Ticket, Message, KnowledgeArticle

class UserSerializer(serializers.ModelSerializer):
    class Meta: model = User; fields = ['id', 'username', 'email', 'first_name', 'last_name']

class SignupSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=120)
    email = serializers.EmailField()
    password = serializers.CharField(min_length=8, write_only=True)
    organization = serializers.CharField(max_length=160)
    def create(self, data):
        user = User.objects.create_user(username=data['email'], email=data['email'], password=data['password'], first_name=data['name'])
        base = slugify(data['organization']) or 'workspace'; slug = base; number = 2
        while Organization.objects.filter(slug=slug).exists(): slug = f'{base}-{number}'; number += 1
        org = Organization.objects.create(name=data['organization'], slug=slug)
        Membership.objects.create(user=user, organization=org, role='owner')
        return user

class MessageSerializer(serializers.ModelSerializer):
    author_name = serializers.SerializerMethodField()
    class Meta: model = Message; fields = ['id', 'body', 'is_internal', 'created_at', 'author_name']
    def get_author_name(self, obj): return obj.author.get_full_name() or obj.author.username if obj.author else 'Customer'

class TicketSerializer(serializers.ModelSerializer):
    messages = MessageSerializer(many=True, read_only=True)
    assignee_name = serializers.SerializerMethodField()
    class Meta: model = Ticket; fields = ['id','subject','requester_name','requester_email','status','priority','assignee','assignee_name','tags','created_at','updated_at','messages']
    def get_assignee_name(self, obj): return (obj.assignee.get_full_name() or obj.assignee.username) if obj.assignee else None

class ArticleSerializer(serializers.ModelSerializer):
    class Meta: model = KnowledgeArticle; fields = ['id','title','body','created_at','updated_at']
