from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .views import (
    ActionConnectorViewSet,
    ArticleViewSet,
    MacroViewSet,
    ProposedActionViewSet,
    SignupView,
    TicketViewSet,
    TriggerRuleViewSet,
    accept_invite,
    agents,
    audit_logs,
    dashboard,
    inbound_email_webhook,
    me,
    organization_settings,
    password_reset_confirm,
    password_reset_request,
    public_portal_info,
    public_portal_submit,
    submit_csat,
    team_invitation_revoke,
    team_invite,
    team_member_detail,
    team_overview,
    whatsapp_webhook,
)

router = DefaultRouter()
router.register('tickets', TicketViewSet, basename='ticket')
router.register('articles', ArticleViewSet, basename='article')
router.register('macros', MacroViewSet, basename='macro')
router.register('triggers', TriggerRuleViewSet, basename='trigger')
router.register('actions', ProposedActionViewSet, basename='action')
router.register('connectors', ActionConnectorViewSet, basename='connector')

urlpatterns = [
    path('auth/signup/', SignupView.as_view(), name='signup'),
    path('auth/login/', TokenObtainPairView.as_view(), name='login'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/accept-invite/', accept_invite, name='accept_invite'),
    path('auth/password-reset/request/', password_reset_request, name='password_reset_request'),
    path('auth/password-reset/confirm/', password_reset_confirm, name='password_reset_confirm'),
    path('me/', me, name='me'),
    path('organization/', organization_settings, name='organization_settings'),
    path('audit-logs/', audit_logs, name='audit_logs'),
    path('agents/', agents, name='agents'),
    path('team/', team_overview, name='team_overview'),
    path('team/invite/', team_invite, name='team_invite'),
    path('team/members/<int:user_id>/', team_member_detail, name='team_member_detail'),
    path('team/invitations/<uuid:invite_id>/', team_invitation_revoke, name='team_invitation_revoke'),
    path('dashboard/', dashboard, name='dashboard'),
    path('public/portal/<slug:slug>/', public_portal_info, name='public_portal_info'),
    path('public/portal/<slug:slug>/tickets/', public_portal_submit, name='public_portal_submit'),
    path('public/csat/<uuid:ticket_id>/', submit_csat, name='submit_csat'),
    path('webhooks/inbound-email/<slug:slug>/', inbound_email_webhook, name='inbound_email_webhook'),
    path('webhooks/whatsapp/<slug:slug>/', whatsapp_webhook, name='whatsapp_webhook'),
    path('', include(router.urls)),
]