import os
from django.contrib.auth import get_user_model
from django.db.models import Q
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .models import AIReplyLog, KnowledgeArticle, Membership, Message, Ticket
from .rag import generate_cited_reply, index_article
from .serializers import (
    AIReplyLogSerializer,
    AgentSerializer,
    ArticleSerializer,
    MessageSerializer,
    SignupSerializer,
    TicketSerializer,
    UserSerializer,
)

User = get_user_model()


def organization_for(user):
    membership = Membership.objects.select_related('organization').filter(user=user).first()
    return membership.organization if membership else None


class SignupView(APIView):
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        serializer = SignupSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = serializer.save()
        refresh = RefreshToken.for_user(user)
        return Response(
            {
                'user': UserSerializer(user).data,
                'access': str(refresh.access_token),
                'refresh': str(refresh),
            },
            status=status.HTTP_201_CREATED,
        )


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def me(request):
    org = organization_for(request.user)
    return Response({
        'user': UserSerializer(request.user).data,
        'organization': {'id': str(org.id), 'name': org.name, 'slug': org.slug} if org else None,
    })


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def agents(request):
    org = organization_for(request.user)
    if not org:
        return Response([])
    users = User.objects.filter(memberships__organization=org).distinct()
    return Response(AgentSerializer(users, many=True, context={'organization': org}).data)


class TicketViewSet(viewsets.ModelViewSet):
    serializer_class = TicketSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return Ticket.objects.none()
        qs = Ticket.objects.filter(organization=org).select_related('assignee').prefetch_related('messages__author')
        search = self.request.query_params.get('search', '').strip()
        status_filter = self.request.query_params.get('status', '').strip()
        if search:
            qs = qs.filter(
                Q(subject__icontains=search)
                | Q(requester_name__icontains=search)
                | Q(requester_email__icontains=search)
            )
        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        return qs

    def perform_create(self, serializer):
        org = organization_for(self.request.user)
        if not org:
            raise ValidationError({'detail': 'No organization found for this user.'})
        ticket = serializer.save(organization=org, assignee=self.request.user)
        initial_body = self.request.data.get('body', '').strip()
        if initial_body:
            Message.objects.create(ticket=ticket, author=None, body=initial_body, is_internal=False)

    def perform_update(self, serializer):
        org = organization_for(self.request.user)
        assignee = serializer.validated_data.get('assignee')
        if assignee and not Membership.objects.filter(organization=org, user=assignee).exists():
            raise ValidationError({'assignee': 'Assignee must belong to your organization.'})
        serializer.save()

    @action(detail=True, methods=['post'])
    def messages(self, request, pk=None):
        ticket = self.get_object()
        serializer = MessageSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        msg = serializer.save(ticket=ticket, author=request.user)
        ticket.save(update_fields=['updated_at'])
        return Response(MessageSerializer(msg).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def ai_reply(self, request, pk=None):
        ticket = self.get_object()
        log = generate_cited_reply(ticket, user=request.user)
        return Response(AIReplyLogSerializer(log).data)

    @action(detail=True, methods=['post'])
    def ai_feedback(self, request, pk=None):
        ticket = self.get_object()
        log_id = request.data.get('log_id')
        rating = request.data.get('rating')
        note = request.data.get('feedback_note', '').strip()

        if rating not in (AIReplyLog.RATING_UP, AIReplyLog.RATING_DOWN):
            return Response({'detail': 'Rating must be "up" or "down".'}, status=status.HTTP_400_BAD_REQUEST)

        log = AIReplyLog.objects.filter(id=log_id, ticket=ticket, organization=ticket.organization).first()
        if not log:
            return Response({'detail': 'AI reply log not found.'}, status=status.HTTP_404_NOT_FOUND)

        log.rating = rating
        log.feedback_note = note
        log.save(update_fields=['rating', 'feedback_note'])
        return Response(AIReplyLogSerializer(log).data)


class ArticleViewSet(viewsets.ModelViewSet):
    serializer_class = ArticleSerializer
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return KnowledgeArticle.objects.none()
        return KnowledgeArticle.objects.filter(organization=org)

    def perform_create(self, serializer):
        org = organization_for(self.request.user)
        if not org:
            raise ValidationError({'detail': 'No organization found for this user.'})
        article = serializer.save(organization=org, source_type=KnowledgeArticle.SOURCE_TEXT)
        index_article(article)

    @action(detail=False, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def upload(self, request):
        org = organization_for(request.user)
        if not org:
            return Response({'detail': 'No organization found for this user.'}, status=status.HTTP_400_BAD_REQUEST)

        uploaded = request.FILES.get('file')
        if not uploaded:
            return Response({'detail': 'Please attach a PDF, DOCX, or TXT file.'}, status=status.HTTP_400_BAD_REQUEST)

        ext = os.path.splitext(uploaded.name)[1].lower()
        ext_map = {
            '.pdf': KnowledgeArticle.SOURCE_PDF,
            '.docx': KnowledgeArticle.SOURCE_DOCX,
            '.txt': KnowledgeArticle.SOURCE_TXT,
            '.md': KnowledgeArticle.SOURCE_TXT,
        }
        source_type = ext_map.get(ext)
        if not source_type:
            return Response(
                {'detail': 'Unsupported file type. Upload PDF, DOCX, TXT, or MD.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        title = (request.data.get('title') or '').strip() or uploaded.name
        article = KnowledgeArticle.objects.create(
            organization=org,
            title=title,
            file=uploaded,
            source_type=source_type,
            status=KnowledgeArticle.STATUS_PROCESSING,
        )
        index_article(article)
        return Response(ArticleSerializer(article, context={'request': request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def reindex(self, request, pk=None):
        article = self.get_object()
        index_article(article)
        return Response(ArticleSerializer(article, context={'request': request}).data)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def dashboard(request):
    org = organization_for(request.user)
    if not org:
        return Response({
            'total_tickets': 0,
            'open_tickets': 0,
            'pending_tickets': 0,
            'resolved_tickets': 0,
            'closed_tickets': 0,
            'ai_assisted_replies': 0,
            'recent_tickets': [],
        })

    qs = Ticket.objects.filter(organization=org)
    return Response({
        'total_tickets': qs.count(),
        'open_tickets': qs.filter(status=Ticket.STATUS_OPEN).count(),
        'pending_tickets': qs.filter(status=Ticket.STATUS_PENDING).count(),
        'resolved_tickets': qs.filter(status=Ticket.STATUS_RESOLVED).count(),
        'closed_tickets': qs.filter(status=Ticket.STATUS_CLOSED).count(),
        'ai_assisted_replies': AIReplyLog.objects.filter(organization=org).count(),
        'recent_tickets': TicketSerializer(qs[:5], many=True).data,
    })
