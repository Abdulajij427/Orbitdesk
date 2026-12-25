from django.contrib import admin
from .models import Organization, Membership, Ticket, Message, KnowledgeArticle
admin.site.register([Organization, Membership, Ticket, Message, KnowledgeArticle])
