import csv
import json
import os
import re
import uuid
from datetime import timedelta

from django.conf import settings as django_settings
from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core.mail import EmailMessage, send_mail
from django.db.models import Case, IntegerField, Q, Value, When
from django.http import HttpResponse, StreamingHttpResponse
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .actions_engine import detect_and_propose_actions, execute_proposed_action, propose_action
from .connectors import dispatch_to_connector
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
from .rag import generate_cited_reply, index_article
from .serializers import (
    AIReplyLogSerializer,
    ActionConnectorSerializer,
    ActionDeliverySerializer,
    AgentSerializer,
    ArticleSerializer,
    AuditLogSerializer,
    MacroSerializer,
    MessageSerializer,
    OrganizationSerializer,
    ProposedActionSerializer,
    SignupSerializer,
    TeamInvitationSerializer,
    TeamInviteCreateSerializer,
    TicketSerializer,
    TriggerRuleSerializer,
    UserSerializer,
)
from .workflows import apply_macro_to_ticket, run_triggers_for_ticket

User = get_user_model()
MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024  # 10 MB per file


# ==================== Helpers ====================

def membership_for(user):
    return Membership.objects.select_related('organization').filter(user=user).first()


def organization_for(user):
    membership = membership_for(user)
    return membership.organization if membership else None


def log_audit(org, actor, action, target='', metadata=None):
    if not org:
        return
    AuditLog.objects.create(
        organization=org,
        actor=actor,
        action=action,
        target=target,
        metadata=metadata or {},
    )


def require_org_manager(user):
    membership = membership_for(user)
    if not membership:
        raise ValidationError({'detail': 'No organization found for this user.'})
    if membership.role not in (Membership.ROLE_OWNER, Membership.ROLE_ADMIN):
        raise PermissionDenied('Only workspace owners or admins can perform this action.')
    return membership.organization, membership


def ordered_org_users(org):
    role_rank = Case(
        When(memberships__role=Membership.ROLE_OWNER, then=Value(0)),
        When(memberships__role=Membership.ROLE_ADMIN, then=Value(1)),
        default=Value(2),
        output_field=IntegerField(),
    )
    return (
        User.objects.filter(memberships__organization=org)
        .annotate(role_rank=role_rank)
        .order_by('role_rank', 'first_name', 'email')
        .distinct()
    )


def pick_round_robin_assignee(org):
    memberships = list(Membership.objects.select_related('user').filter(organization=org))
    if not memberships:
        return None
    best = min(
        memberships,
        key=lambda m: Ticket.objects.filter(
            organization=org,
            assignee=m.user,
            status__in=[Ticket.STATUS_OPEN, Ticket.STATUS_PENDING],
        ).count(),
    )
    return best.user


def send_ticket_notification(ticket, subject, message_body):
    if not os.getenv('EMAIL_HOST', '').strip():
        return False
    try:
        from_email = os.getenv('DEFAULT_FROM_EMAIL', 'support@orbitdesk.local')
        send_mail(subject, message_body, from_email, [ticket.requester_email], fail_silently=True)
        return True
    except Exception:
        return False


def send_threaded_outbound_email(ticket, msg, attachments=None):
    """
    Sends a threaded email reply with [OD-XXXX] reference + In-Reply-To headers + attachments.
    Returns (external_message_id, delivery_status).
    """
    outbound_msg_id = f'<orbitdesk-{msg.id}@{ticket.organization.slug}.local>'
    if not os.getenv('EMAIL_HOST', '').strip():
        return outbound_msg_id, Message.DELIVERY_SENT

    from_email = os.getenv('DEFAULT_FROM_EMAIL', f'support@{ticket.organization.slug}.orbitdesk.local')
    headers = {'Message-ID': outbound_msg_id}
    if ticket.external_thread_id:
        headers['In-Reply-To'] = ticket.external_thread_id
        headers['References'] = ticket.external_thread_id

    subject = f'[{ticket.reference_code}] Re: {ticket.subject}'
    email = EmailMessage(
        subject=subject,
        body=msg.body,
        from_email=from_email,
        to=[ticket.requester_email],
        headers=headers,
    )
    for att in attachments or []:
        try:
            att.file.open('rb')
            email.attach(att.filename, att.file.read(), att.content_type or 'application/octet-stream')
            att.file.close()
        except Exception:
            continue

    try:
        email.send(fail_silently=False)
        return outbound_msg_id, Message.DELIVERY_DELIVERED
    except Exception:
        return outbound_msg_id, Message.DELIVERY_FAILED


def find_existing_ticket_for_email(org, from_email, subject, body, in_reply_to='', references=''):
    # 1. Exact Message-ID header match
    candidate_ids = [c.strip() for c in [in_reply_to] + (references or '').split() if c.strip()]
    if candidate_ids:
        matched_msg = (
            Message.objects.select_related('ticket')
            .filter(ticket__organization=org, external_message_id__in=candidate_ids)
            .first()
        )
        if matched_msg:
            return matched_msg.ticket

    # 2. Reference code match like [OD-1234ABCD]
    ref_match = re.search(r'(OD-[A-F0-9]{8})', f'{subject} {body}', flags=re.IGNORECASE)
    if ref_match:
        ref = ref_match.group(1).upper()
        matched_ticket = Ticket.objects.filter(organization=org, reference_code=ref).first()
        if matched_ticket:
            return matched_ticket

    # 3. Fallback: latest active ticket from same customer email with matching subject
    if from_email and subject.lower().startswith('re:'):
        return (
            Ticket.objects.filter(organization=org, requester_email=from_email)
            .exclude(status=Ticket.STATUS_CLOSED)
            .order_by('-updated_at')
            .first()
        )
    return None


def maybe_auto_resolve_ticket(ticket):
    org = ticket.organization
    if not org.auto_resolve_enabled:
        return None
    try:
        log = generate_cited_reply(ticket, user=None)
    except Exception:
        return None

    if log.confidence >= (org.auto_resolve_threshold or 0.85) and (log.draft or '').strip():
        Message.objects.create(
            ticket=ticket,
            author=None,
            body=log.draft.strip(),
            is_internal=False,
            direction=Message.DIR_OUTBOUND,
            channel=ticket.channel,
        )
        tags = list(ticket.tags or [])
        if 'ai-resolved' not in tags:
            tags.append('ai-resolved')
        ticket.tags = tags
        ticket.status = Ticket.STATUS_RESOLVED
        ticket.ai_resolved = True
        ticket.save(update_fields=['status', 'ai_resolved', 'tags', 'updated_at'])
        log_audit(org, None, 'ai.auto_resolved', ticket.subject, {'confidence': round(log.confidence, 2)})
        return log
    return None


# ==================== Auth & Account ====================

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


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def accept_invite(request):
    invite_token = (request.data.get('token') or '').strip()
    name = (request.data.get('name') or '').strip()
    password = request.data.get('password') or ''

    if not invite_token:
        return Response({'detail': 'Invite token is required.'}, status=status.HTTP_400_BAD_REQUEST)

    invite = (
        TeamInvitation.objects.select_related('organization')
        .filter(token=invite_token, status=TeamInvitation.STATUS_PENDING)
        .first()
    )
    if not invite:
        return Response({'detail': 'Invalid or expired invitation.'}, status=status.HTTP_404_NOT_FOUND)

    email = invite.email.lower()
    user = User.objects.filter(email=email).first()
    if not user:
        if len(password) < 8:
            return Response({'detail': 'Password must be at least 8 characters.'}, status=status.HTTP_400_BAD_REQUEST)
        full_name = name or invite.name or email.split('@')[0]
        parts = full_name.split(' ', 1)
        user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=parts[0],
            last_name=parts[1] if len(parts) > 1 else '',
        )

    Membership.objects.get_or_create(
        organization=invite.organization,
        user=user,
        defaults={'role': invite.role},
    )
    invite.status = TeamInvitation.STATUS_ACCEPTED
    invite.save(update_fields=['status'])
    log_audit(invite.organization, user, 'team.invite_accepted', email, {'role': invite.role})

    refresh = RefreshToken.for_user(user)
    return Response({
        'user': UserSerializer(user).data,
        'organization': OrganizationSerializer(invite.organization).data,
        'access': str(refresh.access_token),
        'refresh': str(refresh),
    })


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def password_reset_request(request):
    email = (request.data.get('email') or '').strip().lower()
    if not email:
        return Response({'detail': 'Email is required.'}, status=status.HTTP_400_BAD_REQUEST)

    user = User.objects.filter(email=email).first()
    payload = {'detail': 'If an account exists for this email, a reset link has been prepared.'}

    if user and django_settings.DEBUG:
        payload['uid'] = urlsafe_base64_encode(force_bytes(user.pk))
        payload['token'] = default_token_generator.make_token(user)

    return Response(payload)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def password_reset_confirm(request):
    uid = (request.data.get('uid') or '').strip()
    reset_token = (request.data.get('token') or '').strip()
    new_password = request.data.get('new_password') or ''

    if not uid or not reset_token or len(new_password) < 8:
        return Response(
            {'detail': 'Valid uid, token, and a password of at least 8 characters are required.'},
            status=status.HTTP_400_BAD_REQUEST,
        )

    try:
        user_id = force_str(urlsafe_base64_decode(uid))
        user = User.objects.get(pk=user_id)
    except (TypeError, ValueError, OverflowError, User.DoesNotExist):
        return Response({'detail': 'Invalid reset link.'}, status=status.HTTP_400_BAD_REQUEST)

    if not default_token_generator.check_token(user, reset_token):
        return Response({'detail': 'Reset token is invalid or expired.'}, status=status.HTTP_400_BAD_REQUEST)

    user.set_password(new_password)
    user.save(update_fields=['password'])
    return Response({'detail': 'Password updated successfully. You can now sign in.'})


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def me(request):
    membership = membership_for(request.user)
    org = membership.organization if membership else None
    return Response({
        'user': UserSerializer(request.user).data,
        'role': membership.role if membership else Membership.ROLE_AGENT,
        'organization': OrganizationSerializer(org).data if org else None,
    })


# ==================== Organization, Team & Audit ====================

@api_view(['GET', 'PATCH'])
@permission_classes([permissions.IsAuthenticated])
def organization_settings(request):
    if request.method == 'GET':
        org = organization_for(request.user)
        if not org:
            return Response({'detail': 'No organization found.'}, status=status.HTTP_404_NOT_FOUND)
        return Response(OrganizationSerializer(org).data)

    org, _ = require_org_manager(request.user)
    serializer = OrganizationSerializer(org, data=request.data, partial=True)
    serializer.is_valid(raise_exception=True)
    serializer.save()
    log_audit(org, request.user, 'organization.updated', org.name, {'fields': list(request.data.keys())})
    return Response(serializer.data)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def audit_logs(request):
    org, _ = require_org_manager(request.user)
    logs = AuditLog.objects.select_related('actor').filter(organization=org)[:50]
    return Response(AuditLogSerializer(logs, many=True).data)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def agents(request):
    org = organization_for(request.user)
    if not org:
        return Response([])
    users = ordered_org_users(org)
    return Response(AgentSerializer(users, many=True, context={'organization': org}).data)


@api_view(['GET'])
@permission_classes([permissions.IsAuthenticated])
def team_overview(request):
    org = organization_for(request.user)
    if not org:
        return Response({'members': [], 'invitations': []})

    users = ordered_org_users(org)
    invitations = TeamInvitation.objects.filter(
        organization=org,
        status=TeamInvitation.STATUS_PENDING,
    ).select_related('invited_by')

    return Response({
        'members': AgentSerializer(users, many=True, context={'organization': org}).data,
        'invitations': TeamInvitationSerializer(invitations, many=True).data,
    })


@api_view(['POST'])
@permission_classes([permissions.IsAuthenticated])
def team_invite(request):
    org, actor_membership = require_org_manager(request.user)
    serializer = TeamInviteCreateSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)

    email = serializer.validated_data['email'].lower()
    name = (serializer.validated_data.get('name') or '').strip()
    role = serializer.validated_data['role']
    password = (serializer.validated_data.get('password') or '').strip()

    if role == Membership.ROLE_ADMIN and actor_membership.role != Membership.ROLE_OWNER:
        raise PermissionDenied('Only workspace owners can invite admins.')

    existing_user = User.objects.filter(email=email).first()
    if existing_user:
        if Membership.objects.filter(organization=org, user=existing_user).exists():
            return Response(
                {'detail': 'This person is already a member of your workspace.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        Membership.objects.create(organization=org, user=existing_user, role=role)
        TeamInvitation.objects.filter(
            organization=org, email=email, status=TeamInvitation.STATUS_PENDING
        ).update(status=TeamInvitation.STATUS_ACCEPTED)
        log_audit(org, request.user, 'team.member_added', email, {'role': role})
        return Response({
            'mode': 'added_existing',
            'member': AgentSerializer(existing_user, context={'organization': org}).data,
        }, status=status.HTTP_201_CREATED)

    if password:
        full_name = name or email.split('@')[0]
        parts = full_name.split(' ', 1)
        new_user = User.objects.create_user(
            username=email,
            email=email,
            password=password,
            first_name=parts[0],
            last_name=parts[1] if len(parts) > 1 else '',
        )
        Membership.objects.create(organization=org, user=new_user, role=role)
        TeamInvitation.objects.filter(
            organization=org, email=email, status=TeamInvitation.STATUS_PENDING
        ).update(status=TeamInvitation.STATUS_ACCEPTED)
        log_audit(org, request.user, 'team.account_created', email, {'role': role})
        return Response({
            'mode': 'created_account',
            'member': AgentSerializer(new_user, context={'organization': org}).data,
        }, status=status.HTTP_201_CREATED)

    existing_invite = TeamInvitation.objects.filter(
        organization=org,
        email=email,
        status=TeamInvitation.STATUS_PENDING,
    ).first()
    if existing_invite:
        existing_invite.role = role
        if name:
            existing_invite.name = name
        existing_invite.save(update_fields=['role', 'name'])
        log_audit(org, request.user, 'team.invite_updated', email, {'role': role})
        return Response({
            'mode': 'invited',
            'invitation': TeamInvitationSerializer(existing_invite).data,
        })

    invite = TeamInvitation.objects.create(
        organization=org,
        name=name,
        email=email,
        role=role,
        invited_by=request.user,
    )
    log_audit(org, request.user, 'team.invited', email, {'role': role})
    return Response({
        'mode': 'invited',
        'invitation': TeamInvitationSerializer(invite).data,
    }, status=status.HTTP_201_CREATED)


@api_view(['PATCH', 'DELETE'])
@permission_classes([permissions.IsAuthenticated])
def team_member_detail(request, user_id):
    org, actor_membership = require_org_manager(request.user)
    target_membership = (
        Membership.objects.select_related('user')
        .filter(organization=org, user_id=user_id)
        .first()
    )
    if not target_membership:
        return Response({'detail': 'Team member not found.'}, status=status.HTTP_404_NOT_FOUND)

    owner_count = Membership.objects.filter(organization=org, role=Membership.ROLE_OWNER).count()

    if request.method == 'PATCH':
        new_role = request.data.get('role')
        valid_roles = [Membership.ROLE_OWNER, Membership.ROLE_ADMIN, Membership.ROLE_AGENT]
        if new_role not in valid_roles:
            return Response(
                {'detail': 'Invalid role. Choose owner, admin, or agent.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if actor_membership.role != Membership.ROLE_OWNER and (
            target_membership.role == Membership.ROLE_OWNER or new_role == Membership.ROLE_OWNER
        ):
            raise PermissionDenied('Only workspace owners can manage owner roles.')

        if target_membership.role == Membership.ROLE_OWNER and new_role != Membership.ROLE_OWNER and owner_count <= 1:
            return Response({'detail': 'You cannot demote the last workspace owner.'}, status=status.HTTP_400_BAD_REQUEST)

        old_role = target_membership.role
        target_membership.role = new_role
        target_membership.save(update_fields=['role'])
        log_audit(
            org,
            request.user,
            'team.role_changed',
            target_membership.user.email,
            {'from': old_role, 'to': new_role},
        )
        return Response(AgentSerializer(target_membership.user, context={'organization': org}).data)

    if target_membership.role == Membership.ROLE_OWNER:
        if actor_membership.role != Membership.ROLE_OWNER:
            raise PermissionDenied('Only workspace owners can remove another owner.')
        if owner_count <= 1:
            return Response({'detail': 'You cannot remove the last workspace owner.'}, status=status.HTTP_400_BAD_REQUEST)

    if target_membership.user_id == request.user.id and owner_count <= 1 and actor_membership.role == Membership.ROLE_OWNER:
        return Response({'detail': 'Transfer ownership before removing yourself.'}, status=status.HTTP_400_BAD_REQUEST)

    removed_email = target_membership.user.email
    Ticket.objects.filter(organization=org, assignee=target_membership.user).update(assignee=None)
    target_membership.delete()
    log_audit(org, request.user, 'team.member_removed', removed_email)
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['DELETE'])
@permission_classes([permissions.IsAuthenticated])
def team_invitation_revoke(request, invite_id):
    org, _ = require_org_manager(request.user)
    invite = TeamInvitation.objects.filter(
        id=invite_id,
        organization=org,
        status=TeamInvitation.STATUS_PENDING,
    ).first()
    if not invite:
        return Response({'detail': 'Pending invitation not found.'}, status=status.HTTP_404_NOT_FOUND)
    invite.status = TeamInvitation.STATUS_REVOKED
    invite.save(update_fields=['status'])
    log_audit(org, request.user, 'team.invite_revoked', invite.email)
    return Response(status=status.HTTP_204_NO_CONTENT)


# ==================== Tickets & AI ====================

class TicketViewSet(viewsets.ModelViewSet):
    serializer_class = TicketSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return Ticket.objects.none()
        qs = (
            Ticket.objects.filter(organization=org)
            .select_related('assignee')
            .prefetch_related('messages__author', 'messages__attachments')
        )
        search = self.request.query_params.get('search', '').strip()
        status_filter = self.request.query_params.get('status', '').strip()
        priority_filter = self.request.query_params.get('priority', '').strip()
        if search:
            qs = qs.filter(
                Q(subject__icontains=search)
                | Q(reference_code__icontains=search)
                | Q(requester_name__icontains=search)
                | Q(requester_email__icontains=search)
            )
        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        if priority_filter and priority_filter != 'all':
            qs = qs.filter(priority=priority_filter)
        return qs

    def perform_create(self, serializer):
        org = organization_for(self.request.user)
        if not org:
            raise ValidationError({'detail': 'No organization found for this user.'})
        ticket = serializer.save(organization=org, assignee=self.request.user)
        initial_body = (self.request.data.get('body') or '').strip()
        if initial_body:
            Message.objects.create(
                ticket=ticket,
                author=None,
                body=initial_body,
                is_internal=False,
                direction=Message.DIR_INBOUND,
                channel=ticket.channel,
            )
        run_triggers_for_ticket(ticket, initial_body=initial_body)
        if org.ai_actions_enabled:
            detect_and_propose_actions(ticket)

    def perform_update(self, serializer):
        org = organization_for(self.request.user)
        assignee = serializer.validated_data.get('assignee')
        if assignee and not Membership.objects.filter(organization=org, user=assignee).exists():
            raise ValidationError({'assignee': 'Assignee must belong to your organization.'})
        serializer.save()

    @action(detail=True, methods=['post'], parser_classes=[JSONParser, MultiPartParser, FormParser])
    def messages(self, request, pk=None):
        ticket = self.get_object()
        body = (request.data.get('body') or '').strip()
        raw_internal = request.data.get('is_internal', False)
        is_internal = raw_internal in (True, 'true', 'True', '1', 1)

        if not body and not request.FILES:
            return Response({'detail': 'Message body or attachment is required.'}, status=status.HTTP_400_BAD_REQUEST)

        msg = Message.objects.create(
            ticket=ticket,
            author=request.user,
            body=body or '(Attachment)',
            is_internal=is_internal,
            direction=Message.DIR_INTERNAL if is_internal else Message.DIR_OUTBOUND,
            channel='api' if is_internal else ticket.channel,
            delivery_status=Message.DELIVERY_SENT,
        )

        saved_attachments = []
        uploaded_files = request.FILES.getlist('attachments') or request.FILES.getlist('file')
        for f in uploaded_files:
            if f.size > MAX_ATTACHMENT_BYTES:
                continue
            saved_attachments.append(
                MessageAttachment.objects.create(
                    message=msg,
                    file=f,
                    filename=f.name[:240],
                    content_type=(getattr(f, 'content_type', '') or '')[:120],
                    file_size=f.size,
                )
            )

        if not is_internal and ticket.channel == 'email':
            ext_id, deliv_status = send_threaded_outbound_email(ticket, msg, attachments=saved_attachments)
            msg.external_message_id = ext_id
            msg.delivery_status = deliv_status
            msg.save(update_fields=['external_message_id', 'delivery_status'])
            if not ticket.external_thread_id:
                ticket.external_thread_id = ext_id
                ticket.save(update_fields=['external_thread_id', 'updated_at'])

        ticket.save(update_fields=['updated_at'])
        return Response(MessageSerializer(msg, context={'request': request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def apply_macro(self, request, pk=None):
        ticket = self.get_object()
        macro_id = request.data.get('macro_id')
        macro = Macro.objects.filter(id=macro_id, organization=ticket.organization, is_active=True).first()
        if not macro:
            return Response({'detail': 'Macro not found.'}, status=status.HTTP_404_NOT_FOUND)
        ticket, msg = apply_macro_to_ticket(ticket, macro, request.user)
        return Response({
            'ticket': TicketSerializer(ticket, context={'request': request}).data,
            'message': MessageSerializer(msg, context={'request': request}).data,
        })

    @action(detail=True, methods=['post'])
    def propose_actions(self, request, pk=None):
        ticket = self.get_object()
        created = detect_and_propose_actions(ticket)
        return Response(ProposedActionSerializer(created, many=True).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def ai_reply(self, request, pk=None):
        ticket = self.get_object()
        log = generate_cited_reply(ticket, user=request.user)
        return Response(AIReplyLogSerializer(log).data)

    @action(detail=True, methods=['post'])
    def ai_reply_stream(self, request, pk=None):
        ticket = self.get_object()

        def event_stream():
            log = generate_cited_reply(ticket, user=request.user)
            words = (log.draft or '').split(' ')
            for i, word in enumerate(words):
                chunk = word if i == 0 else f' {word}'
                yield f"data: {json.dumps({'type': 'token', 'content': chunk})}\n\n"
            yield f"data: {json.dumps({'type': 'done', 'log': AIReplyLogSerializer(log).data})}\n\n"

        response = StreamingHttpResponse(event_stream(), content_type='text/event-stream')
        response['Cache-Control'] = 'no-cache'
        response['X-Accel-Buffering'] = 'no'
        return response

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

    @action(detail=False, methods=['post'])
    def bulk_update(self, request):
        org = organization_for(request.user)
        if not org:
            return Response({'detail': 'No organization found.'}, status=status.HTTP_400_BAD_REQUEST)

        ids = request.data.get('ids') or []
        if not isinstance(ids, list) or not ids:
            return Response({'detail': 'Select at least one ticket.'}, status=status.HTTP_400_BAD_REQUEST)

        updates = {}
        new_status = request.data.get('status')
        new_priority = request.data.get('priority')

        if new_status:
            if new_status not in [c[0] for c in Ticket.STATUS_CHOICES]:
                return Response({'detail': 'Invalid status.'}, status=status.HTTP_400_BAD_REQUEST)
            updates['status'] = new_status

        if new_priority:
            if new_priority not in [c[0] for c in Ticket.PRIORITY_CHOICES]:
                return Response({'detail': 'Invalid priority.'}, status=status.HTTP_400_BAD_REQUEST)
            updates['priority'] = new_priority

        if not updates:
            return Response({'detail': 'Provide status or priority to update.'}, status=status.HTTP_400_BAD_REQUEST)

        updates['updated_at'] = timezone.now()
        updated_count = Ticket.objects.filter(organization=org, id__in=ids).update(**updates)
        log_audit(org, request.user, 'tickets.bulk_updated', f'{updated_count} ticket(s)', {
            k: v for k, v in updates.items() if k != 'updated_at'
        })
        return Response({'updated': updated_count})

    @action(detail=False, methods=['get'])
    def export_csv(self, request):
        qs = self.get_queryset()
        response = HttpResponse(content_type='text/csv')
        response['Content-Disposition'] = 'attachment; filename="orbitdesk-tickets.csv"'

        writer = csv.writer(response)
        writer.writerow([
            'Reference', 'ID', 'Subject', 'Customer Name', 'Customer Email',
            'Channel', 'Status', 'Priority', 'Assignee', 'Tags',
            'AI Resolved', 'CSAT', 'Created At', 'Updated At',
        ])
        for t in qs:
            assignee_name = ''
            if t.assignee:
                assignee_name = f'{t.assignee.first_name} {t.assignee.last_name}'.strip() or t.assignee.email
            writer.writerow([
                t.reference_code,
                str(t.id),
                t.subject,
                t.requester_name,
                t.requester_email,
                t.channel,
                t.status,
                t.priority,
                assignee_name or 'Unassigned',
                ', '.join(t.tags or []),
                'Yes' if t.ai_resolved else 'No',
                t.csat_rating or '',
                t.created_at.isoformat(),
                t.updated_at.isoformat(),
            ])
        return response


# ==================== AI Action Engine & Live Connectors ====================

class ProposedActionViewSet(viewsets.ModelViewSet):
    serializer_class = ProposedActionSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return ProposedAction.objects.none()
        qs = ProposedAction.objects.filter(organization=org).select_related('ticket', 'reviewed_by')
        status_filter = self.request.query_params.get('status', '').strip()
        ticket_filter = self.request.query_params.get('ticket', '').strip()
        if status_filter and status_filter != 'all':
            qs = qs.filter(status=status_filter)
        if ticket_filter:
            qs = qs.filter(ticket_id=ticket_filter)
        return qs

    def create(self, request, *args, **kwargs):
        org = organization_for(request.user)
        if not org:
            return Response({'detail': 'No organization found.'}, status=status.HTTP_400_BAD_REQUEST)

        ticket_id = request.data.get('ticket')
        ticket = Ticket.objects.filter(id=ticket_id, organization=org).first()
        if not ticket:
            return Response({'detail': 'Ticket not found in your workspace.'}, status=status.HTTP_404_NOT_FOUND)

        action_type = request.data.get('action_type') or ProposedAction.TYPE_REFUND
        if action_type not in [c[0] for c in ProposedAction.TYPE_CHOICES]:
            return Response({'detail': 'Invalid action_type.'}, status=status.HTTP_400_BAD_REQUEST)

        title = (request.data.get('title') or '').strip()
        if not title:
            return Response({'detail': 'Title is required.'}, status=status.HTTP_400_BAD_REQUEST)

        raw_amount = request.data.get('amount')
        amount = None
        if raw_amount not in (None, ''):
            try:
                amount = float(raw_amount)
            except (TypeError, ValueError):
                return Response({'detail': 'Amount must be a valid number.'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            confidence = max(0.0, min(1.0, float(request.data.get('confidence', 0.82))))
        except (TypeError, ValueError):
            confidence = 0.82

        pa = propose_action(
            ticket=ticket,
            action_type=action_type,
            title=title,
            rationale=(request.data.get('rationale') or '').strip(),
            payload=request.data.get('payload') if isinstance(request.data.get('payload'), dict) else {},
            amount=amount,
            confidence=confidence,
        )
        return Response(ProposedActionSerializer(pa).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'])
    def approve(self, request, pk=None):
        pa = self.get_object()
        if pa.status != ProposedAction.STATUS_PENDING:
            return Response({'detail': f'Action is already {pa.status}.'}, status=status.HTTP_400_BAD_REQUEST)
        note = (request.data.get('review_note') or '').strip()
        pa.status = ProposedAction.STATUS_APPROVED
        pa.reviewed_by = request.user
        pa.reviewed_at = timezone.now()
        pa.review_note = note
        pa.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'])
        execute_proposed_action(pa, actor=request.user)
        return Response(ProposedActionSerializer(pa).data)

    @action(detail=True, methods=['post'])
    def reject(self, request, pk=None):
        pa = self.get_object()
        if pa.status != ProposedAction.STATUS_PENDING:
            return Response({'detail': f'Action is already {pa.status}.'}, status=status.HTTP_400_BAD_REQUEST)
        note = (request.data.get('review_note') or '').strip()
        pa.status = ProposedAction.STATUS_REJECTED
        pa.reviewed_by = request.user
        pa.reviewed_at = timezone.now()
        pa.review_note = note
        pa.save(update_fields=['status', 'reviewed_by', 'reviewed_at', 'review_note', 'updated_at'])
        log_audit(pa.organization, request.user, 'action.rejected', pa.title, {
            'ticket_id': str(pa.ticket_id),
            'note': note,
        })
        return Response(ProposedActionSerializer(pa).data)

    @action(detail=True, methods=['get'])
    def deliveries(self, request, pk=None):
        pa = self.get_object()
        qs = ActionDelivery.objects.select_related('connector').filter(proposed_action=pa)
        return Response(ActionDeliverySerializer(qs, many=True).data)


class ActionConnectorViewSet(viewsets.ModelViewSet):
    serializer_class = ActionConnectorSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return ActionConnector.objects.none()
        return ActionConnector.objects.filter(organization=org)

    def perform_create(self, serializer):
        org, _ = require_org_manager(self.request.user)
        connector = serializer.save(organization=org)
        log_audit(org, self.request.user, 'connector.created', connector.name, {
            'type': connector.connector_type,
        })

    def perform_update(self, serializer):
        org, _ = require_org_manager(self.request.user)
        connector = serializer.save()
        log_audit(org, self.request.user, 'connector.updated', connector.name)

    def perform_destroy(self, instance):
        org, _ = require_org_manager(self.request.user)
        name = instance.name
        instance.delete()
        log_audit(org, self.request.user, 'connector.deleted', name)

    @action(detail=True, methods=['post'])
    def test(self, request, pk=None):
        connector = self.get_object()
        delivery = dispatch_to_connector(
            connector,
            event_name='connector.test_ping',
            data={'title': 'OrbitDesk v5.0 Live Connector Test', 'ticket_reference': 'OD-TESTPING'},
        )
        return Response(ActionDeliverySerializer(delivery).data)


# ==================== Knowledge Base ====================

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


# ==================== Workflows ====================

class MacroViewSet(viewsets.ModelViewSet):
    serializer_class = MacroSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return Macro.objects.none()
        return Macro.objects.filter(organization=org)

    def perform_create(self, serializer):
        org, _ = require_org_manager(self.request.user)
        macro = serializer.save(organization=org)
        log_audit(org, self.request.user, 'workflow.macro_created', macro.name)

    def perform_update(self, serializer):
        org, _ = require_org_manager(self.request.user)
        serializer.save()
        log_audit(org, self.request.user, 'workflow.macro_updated', serializer.instance.name)

    def perform_destroy(self, instance):
        org, _ = require_org_manager(self.request.user)
        name = instance.name
        instance.delete()
        log_audit(org, self.request.user, 'workflow.macro_deleted', name)


class TriggerRuleViewSet(viewsets.ModelViewSet):
    serializer_class = TriggerRuleSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        org = organization_for(self.request.user)
        if not org:
            return TriggerRule.objects.none()
        return TriggerRule.objects.filter(organization=org).select_related('action_assign_to')

    def perform_create(self, serializer):
        org, _ = require_org_manager(self.request.user)
        assignee = serializer.validated_data.get('action_assign_to')
        if assignee and not Membership.objects.filter(organization=org, user=assignee).exists():
            raise ValidationError({'action_assign_to': 'Assignee must belong to your organization.'})
        rule = serializer.save(organization=org)
        log_audit(org, self.request.user, 'workflow.trigger_created', rule.name)

    def perform_update(self, serializer):
        org, _ = require_org_manager(self.request.user)
        serializer.save()
        log_audit(org, self.request.user, 'workflow.trigger_updated', serializer.instance.name)

    def perform_destroy(self, instance):
        org, _ = require_org_manager(self.request.user)
        name = instance.name
        instance.delete()
        log_audit(org, self.request.user, 'workflow.trigger_deleted', name)


# ==================== Dashboard Analytics ====================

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
            'unassigned_tickets': 0,
            'ai_assisted_replies': 0,
            'ai_resolved_count': 0,
            'ai_reply_limit': 1000,
            'ai_helpful_count': 0,
            'ai_downvote_count': 0,
            'csat_score': None,
            'csat_good_count': 0,
            'csat_bad_count': 0,
            'pending_actions_count': 0,
            'approved_actions_count': 0,
            'rejected_actions_count': 0,
            'auto_executed_actions_count': 0,
            'resolution_rate': 0,
            'avg_resolution_hours': None,
            'team_count': 0,
            'pending_invites_count': 0,
            'article_count': 0,
            'priority_breakdown': {'low': 0, 'medium': 0, 'high': 0, 'urgent': 0},
            'channel_breakdown': {'portal': 0, 'email': 0, 'widget': 0, 'whatsapp': 0, 'api': 0},
            'trend_7d': [],
            'agent_workload': [],
            'recent_tickets': [],
        })

    qs = Ticket.objects.filter(organization=org)
    total = qs.count()
    resolved_qs = qs.filter(status__in=[Ticket.STATUS_RESOLVED, Ticket.STATUS_CLOSED])
    resolved = qs.filter(status=Ticket.STATUS_RESOLVED).count()
    closed = qs.filter(status=Ticket.STATUS_CLOSED).count()
    ai_qs = AIReplyLog.objects.filter(organization=org)
    action_qs = ProposedAction.objects.filter(organization=org)

    csat_good = qs.filter(csat_rating=Ticket.CSAT_GOOD).count()
    csat_bad = qs.filter(csat_rating=Ticket.CSAT_BAD).count()
    csat_total = csat_good + csat_bad
    csat_score = round((csat_good / csat_total) * 100) if csat_total else None

    durations = [
        max(0.0, (t.updated_at - t.created_at).total_seconds() / 3600.0)
        for t in resolved_qs.only('created_at', 'updated_at')
    ]
    avg_resolution_hours = round(sum(durations) / len(durations), 1) if durations else None

    today = timezone.localdate()
    trend_7d = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        trend_7d.append({
            'date': day.isoformat(),
            'label': day.strftime('%a'),
            'created': qs.filter(created_at__date=day).count(),
            'resolved': resolved_qs.filter(updated_at__date=day).count(),
        })

    memberships = Membership.objects.select_related('user').filter(organization=org)
    agent_workload = []
    for m in memberships:
        user = m.user
        full = f'{user.first_name} {user.last_name}'.strip() or user.username or user.email
        assigned = qs.filter(assignee=user)
        agent_workload.append({
            'id': user.id,
            'name': full,
            'role': m.role,
            'open': assigned.filter(status=Ticket.STATUS_OPEN).count(),
            'pending': assigned.filter(status=Ticket.STATUS_PENDING).count(),
            'resolved': assigned.filter(status__in=[Ticket.STATUS_RESOLVED, Ticket.STATUS_CLOSED]).count(),
            'total': assigned.count(),
        })
    agent_workload.sort(key=lambda row: (-row['open'], -row['total'], row['name'].lower()))

    return Response({
        'total_tickets': total,
        'open_tickets': qs.filter(status=Ticket.STATUS_OPEN).count(),
        'pending_tickets': qs.filter(status=Ticket.STATUS_PENDING).count(),
        'resolved_tickets': resolved,
        'closed_tickets': closed,
        'unassigned_tickets': qs.filter(
            status__in=[Ticket.STATUS_OPEN, Ticket.STATUS_PENDING],
            assignee__isnull=True,
        ).count(),
        'ai_assisted_replies': ai_qs.count(),
        'ai_resolved_count': qs.filter(ai_resolved=True).count(),
        'ai_reply_limit': org.ai_reply_limit,
        'ai_helpful_count': ai_qs.filter(rating=AIReplyLog.RATING_UP).count(),
        'ai_downvote_count': ai_qs.filter(rating=AIReplyLog.RATING_DOWN).count(),
        'csat_score': csat_score,
        'csat_good_count': csat_good,
        'csat_bad_count': csat_bad,
        'pending_actions_count': action_qs.filter(status=ProposedAction.STATUS_PENDING).count(),
        'approved_actions_count': action_qs.filter(status=ProposedAction.STATUS_APPROVED).count(),
        'rejected_actions_count': action_qs.filter(status=ProposedAction.STATUS_REJECTED).count(),
        'auto_executed_actions_count': action_qs.filter(status=ProposedAction.STATUS_AUTO_EXECUTED).count(),
        'resolution_rate': round(((resolved + closed) / total) * 100) if total else 0,
        'avg_resolution_hours': avg_resolution_hours,
        'team_count': memberships.count(),
        'pending_invites_count': TeamInvitation.objects.filter(
            organization=org, status=TeamInvitation.STATUS_PENDING
        ).count(),
        'article_count': KnowledgeArticle.objects.filter(
            organization=org, status=KnowledgeArticle.STATUS_INDEXED
        ).count(),
        'priority_breakdown': {
            'low': qs.filter(priority=Ticket.PRIORITY_LOW).count(),
            'medium': qs.filter(priority=Ticket.PRIORITY_MEDIUM).count(),
            'high': qs.filter(priority=Ticket.PRIORITY_HIGH).count(),
            'urgent': qs.filter(priority=Ticket.PRIORITY_URGENT).count(),
        },
        'channel_breakdown': {
            'portal': qs.filter(channel='portal').count(),
            'email': qs.filter(channel='email').count(),
            'widget': qs.filter(channel='widget').count(),
            'whatsapp': qs.filter(channel='whatsapp').count(),
            'api': qs.filter(channel='api').count(),
        },
        'trend_7d': trend_7d,
        'agent_workload': agent_workload,
        'recent_tickets': TicketSerializer(qs[:5], many=True, context={'request': request}).data,
    })


# ==================== Omnichannel Portal, CSAT & 2-Way Threaded Webhooks ====================

@api_view(['GET'])
@permission_classes([permissions.AllowAny])
def public_portal_info(request, slug):
    org = Organization.objects.filter(slug=slug).first()
    if not org:
        return Response({'detail': 'Support portal not found.'}, status=status.HTTP_404_NOT_FOUND)
    return Response({'name': org.name, 'slug': org.slug, 'brand_color': org.brand_color})


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def public_portal_submit(request, slug):
    org = Organization.objects.filter(slug=slug).first()
    if not org:
        return Response({'detail': 'Support portal not found.'}, status=status.HTTP_404_NOT_FOUND)

    subject = (request.data.get('subject') or '').strip()
    requester_name = (request.data.get('requester_name') or '').strip()
    requester_email = (request.data.get('requester_email') or '').strip().lower()
    body = (request.data.get('body') or '').strip()
    priority = request.data.get('priority') or Ticket.PRIORITY_MEDIUM
    channel = (request.data.get('channel') or 'portal').strip().lower()
    if channel not in ('portal', 'widget'):
        channel = 'portal'

    if not subject or not requester_name or not requester_email or not body:
        return Response({'detail': 'Subject, name, email, and message are required.'}, status=status.HTTP_400_BAD_REQUEST)

    if priority not in [c[0] for c in Ticket.PRIORITY_CHOICES]:
        priority = Ticket.PRIORITY_MEDIUM

    assignee = pick_round_robin_assignee(org)
    ticket = Ticket.objects.create(
        organization=org,
        subject=subject[:240],
        requester_name=requester_name[:160],
        requester_email=requester_email,
        priority=priority,
        assignee=assignee,
        channel=channel,
        tags=[channel],
    )
    Message.objects.create(
        ticket=ticket,
        author=None,
        body=body,
        is_internal=False,
        direction=Message.DIR_INBOUND,
        channel=channel,
    )
    run_triggers_for_ticket(ticket, initial_body=body)
    if org.ai_actions_enabled:
        detect_and_propose_actions(ticket)
    ai_log = maybe_auto_resolve_ticket(ticket)
    log_audit(org, None, f'ticket.{channel}_created', ticket.subject, {'requester': requester_email})
    send_ticket_notification(
        ticket,
        f'[{ticket.reference_code}] {org.name}: {ticket.subject}',
        f'Hi {requester_name},\n\nWe received your request ({ticket.reference_code}). Reply to this email to add updates.\n\n— {org.name} Support',
    )

    return Response({
        'id': str(ticket.id),
        'reference': ticket.reference_code,
        'subject': ticket.subject,
        'status': ticket.status,
        'ai_resolved': ticket.ai_resolved,
        'ai_reply': ai_log.draft if ai_log else None,
        'confidence': round(ai_log.confidence, 2) if ai_log else None,
    }, status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def inbound_email_webhook(request, slug):
    org = Organization.objects.filter(slug=slug).first()
    if not org:
        return Response({'detail': 'Workspace not found.'}, status=status.HTTP_404_NOT_FOUND)

    expected_secret = os.getenv('INBOUND_WEBHOOK_SECRET', '').strip()
    if expected_secret:
        provided = (request.headers.get('X-Webhook-Secret') or '').strip()
        if provided != expected_secret:
            return Response({'detail': 'Invalid webhook secret.'}, status=status.HTTP_403_FORBIDDEN)

    from_email = (request.data.get('from_email') or '').strip().lower()
    from_name = (request.data.get('from_name') or '').strip() or (from_email.split('@')[0] if from_email else 'Customer')
    subject = (request.data.get('subject') or 'Support email').strip()
    body = (request.data.get('body') or '').strip()
    message_id = (request.data.get('message_id') or '').strip() or f'<inbound-{uuid.uuid4()}@email.local>'
    in_reply_to = (request.data.get('in_reply_to') or '').strip()
    references = (request.data.get('references') or '').strip()

    if not from_email or not body:
        return Response({'detail': 'from_email and body are required.'}, status=status.HTTP_400_BAD_REQUEST)

    existing_ticket = find_existing_ticket_for_email(org, from_email, subject, body, in_reply_to, references)
    threaded = existing_ticket is not None

    if threaded:
        ticket = existing_ticket
        if ticket.status in (Ticket.STATUS_PENDING, Ticket.STATUS_RESOLVED):
            ticket.status = Ticket.STATUS_OPEN
            ticket.save(update_fields=['status', 'updated_at'])
        else:
            ticket.save(update_fields=['updated_at'])
        assignee = ticket.assignee
    else:
        assignee = pick_round_robin_assignee(org)
        ticket = Ticket.objects.create(
            organization=org,
            external_thread_id=message_id,
            subject=subject[:240],
            requester_name=from_name[:160],
            requester_email=from_email,
            priority=Ticket.PRIORITY_MEDIUM,
            assignee=assignee,
            channel='email',
            tags=['email'],
        )

    msg = Message.objects.create(
        ticket=ticket,
        author=None,
        body=body,
        is_internal=False,
        direction=Message.DIR_INBOUND,
        channel='email',
        external_message_id=message_id,
        delivery_status=Message.DELIVERY_DELIVERED,
    )

    if not threaded:
        run_triggers_for_ticket(ticket, initial_body=body)
    if org.ai_actions_enabled:
        detect_and_propose_actions(ticket)
    ai_log = maybe_auto_resolve_ticket(ticket) if not threaded else None
    log_audit(org, None, 'ticket.email_threaded' if threaded else 'ticket.email_ingested', ticket.subject, {
        'from': from_email,
        'reference': ticket.reference_code,
    })

    return Response({
        'id': str(ticket.id),
        'reference': ticket.reference_code,
        'threaded': threaded,
        'message_id': str(msg.id),
        'subject': ticket.subject,
        'assignee_id': assignee.id if assignee else None,
        'status': ticket.status,
        'ai_resolved': ticket.ai_resolved,
        'ai_reply': ai_log.draft if ai_log else None,
    }, status=status.HTTP_200_OK if threaded else status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def whatsapp_webhook(request, slug):
    org = Organization.objects.filter(slug=slug).first()
    if not org:
        return Response({'detail': 'Workspace not found.'}, status=status.HTTP_404_NOT_FOUND)

    expected_secret = os.getenv('INBOUND_WEBHOOK_SECRET', '').strip()
    if expected_secret:
        provided = (request.headers.get('X-Webhook-Secret') or '').strip()
        if provided != expected_secret:
            return Response({'detail': 'Invalid webhook secret.'}, status=status.HTTP_403_FORBIDDEN)

    sender_phone = (request.data.get('from') or '').strip()
    sender_name = (request.data.get('name') or '').strip() or sender_phone or 'WhatsApp Customer'
    body = (request.data.get('body') or '').strip()

    if not sender_phone or not body:
        return Response({'detail': 'from and body are required.'}, status=status.HTTP_400_BAD_REQUEST)

    safe_email = f"{sender_phone.replace('+', '').replace(' ', '')}@whatsapp.orbitdesk.local"
    existing_ticket = (
        Ticket.objects.filter(organization=org, requester_email=safe_email, channel='whatsapp')
        .exclude(status=Ticket.STATUS_CLOSED)
        .order_by('-updated_at')
        .first()
    )
    threaded = existing_ticket is not None

    if threaded:
        ticket = existing_ticket
        if ticket.status in (Ticket.STATUS_PENDING, Ticket.STATUS_RESOLVED):
            ticket.status = Ticket.STATUS_OPEN
            ticket.save(update_fields=['status', 'updated_at'])
        else:
            ticket.save(update_fields=['updated_at'])
    else:
        assignee = pick_round_robin_assignee(org)
        ticket = Ticket.objects.create(
            organization=org,
            external_thread_id=f'wa:{sender_phone}',
            subject=f'WhatsApp: {body[:60]}',
            requester_name=sender_name[:160],
            requester_email=safe_email,
            priority=Ticket.PRIORITY_MEDIUM,
            assignee=assignee,
            channel='whatsapp',
            tags=['whatsapp'],
        )

    Message.objects.create(
        ticket=ticket,
        author=None,
        body=body,
        is_internal=False,
        direction=Message.DIR_INBOUND,
        channel='whatsapp',
        delivery_status=Message.DELIVERY_DELIVERED,
    )
    if not threaded:
        run_triggers_for_ticket(ticket, initial_body=body)
    if org.ai_actions_enabled:
        detect_and_propose_actions(ticket)
    ai_log = maybe_auto_resolve_ticket(ticket) if not threaded else None
    log_audit(org, None, 'ticket.whatsapp_threaded' if threaded else 'ticket.whatsapp_ingested', ticket.subject, {
        'from': sender_phone,
        'reference': ticket.reference_code,
    })

    return Response({
        'id': str(ticket.id),
        'reference': ticket.reference_code,
        'threaded': threaded,
        'status': ticket.status,
        'ai_resolved': ticket.ai_resolved,
        'ai_reply': ai_log.draft if ai_log else None,
    }, status=status.HTTP_200_OK if threaded else status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([permissions.AllowAny])
def submit_csat(request, ticket_id):
    ticket = Ticket.objects.filter(id=ticket_id).first()
    if not ticket:
        return Response({'detail': 'Ticket not found.'}, status=status.HTTP_404_NOT_FOUND)

    rating = (request.data.get('rating') or '').strip().lower()
    comment = (request.data.get('comment') or '').strip()
    if rating not in (Ticket.CSAT_GOOD, Ticket.CSAT_BAD):
        return Response({'detail': 'Rating must be "good" or "bad".'}, status=status.HTTP_400_BAD_REQUEST)

    ticket.csat_rating = rating
    ticket.csat_comment = comment[:1000]
    ticket.save(update_fields=['csat_rating', 'csat_comment', 'updated_at'])
    log_audit(ticket.organization, None, 'ticket.csat_submitted', ticket.subject, {'rating': rating})
    return Response({'detail': 'Thank you for your feedback!', 'rating': rating})