from collections import Counter
from django.db.models import Q
from rest_framework import generics, permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.response import Response
from rest_framework_simplejwt.tokens import RefreshToken
from .models import Membership, Ticket, Message, KnowledgeArticle
from .serializers import SignupSerializer, UserSerializer, TicketSerializer, MessageSerializer, ArticleSerializer

def organization_for(user):
    membership = Membership.objects.select_related('organization').filter(user=user).first()
    return membership.organization if membership else None

class SignupView(generics.CreateAPIView):
    serializer_class = SignupSerializer
    permission_classes = [permissions.AllowAny]
    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data); serializer.is_valid(raise_exception=True)
        user = serializer.save(); refresh = RefreshToken.for_user(user)
        return Response({'user': UserSerializer(user).data, 'access': str(refresh.access_token), 'refresh': str(refresh)}, status=status.HTTP_201_CREATED)

@api_view(['GET'])
def me(request):
    org = organization_for(request.user)
    return Response({'user': UserSerializer(request.user).data, 'organization': {'id': org.id, 'name': org.name, 'slug': org.slug} if org else None})

class TicketViewSet(viewsets.ModelViewSet):
    serializer_class = TicketSerializer
    def get_queryset(self):
        org = organization_for(self.request.user)
        qs = Ticket.objects.filter(organization=org).select_related('assignee').prefetch_related('messages') if org else Ticket.objects.none()
        query = self.request.query_params.get('search')
        state = self.request.query_params.get('status')
        if query: qs = qs.filter(Q(subject__icontains=query)|Q(requester_name__icontains=query)|Q(requester_email__icontains=query))
        if state: qs = qs.filter(status=state)
        return qs
    def perform_create(self, serializer): serializer.save(organization=organization_for(self.request.user), assignee=self.request.user)
    @action(detail=True, methods=['post'])
    def messages(self, request, pk=None):
        ticket = self.get_object()
        serializer = MessageSerializer(data=request.data); serializer.is_valid(raise_exception=True)
        message = serializer.save(ticket=ticket, author=request.user)
        return Response(MessageSerializer(message).data, status=201)
    @action(detail=True, methods=['post'])
    def ai_reply(self, request, pk=None):
        ticket = self.get_object(); org = organization_for(request.user)
        terms = set((ticket.subject + ' ' + ' '.join(m.body for m in ticket.messages.all())).lower().split())
        articles = KnowledgeArticle.objects.filter(organization=org)
        ranked = sorted(articles, key=lambda a: len(terms & set((a.title+' '+a.body).lower().split())), reverse=True)
        context = ranked[0] if ranked and set(terms & set((ranked[0].title+' '+ranked[0].body).lower().split())) else None
        draft = f"Hi {ticket.requester_name},\n\nThanks for reaching out about “{ticket.subject}”. "
        draft += f"Based on our help article, {context.body[:420]}" if context else "Our support team is reviewing this and will update you shortly."
        draft += "\n\nBest,\nOrbitDesk Support"
        return Response({'draft': draft, 'source': context.title if context else None})

class ArticleViewSet(viewsets.ModelViewSet):
    serializer_class = ArticleSerializer
    def get_queryset(self):
        org = organization_for(self.request.user)
        return KnowledgeArticle.objects.filter(organization=org) if org else KnowledgeArticle.objects.none()
    def perform_create(self, serializer): serializer.save(organization=organization_for(self.request.user))

@api_view(['GET'])
def dashboard(request):
    org = organization_for(request.user); qs = Ticket.objects.filter(organization=org) if org else Ticket.objects.none()
    status_counts = Counter(qs.values_list('status', flat=True))
    return Response({'total_tickets': qs.count(), 'open_tickets': status_counts['open'], 'pending_tickets': status_counts['pending'], 'resolved_tickets': status_counts['resolved'], 'recent_tickets': TicketSerializer(qs.select_related('assignee')[:5], many=True).data, 'ai_assisted_replies': 0})
