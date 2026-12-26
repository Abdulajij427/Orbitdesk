from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .views import (
    ArticleViewSet,
    SignupView,
    TicketViewSet,
    accept_invite,
    agents,
    dashboard,
    me,
    organization_settings,
    team_invitation_revoke,
    team_invite,
    team_member_detail,
    team_overview,
)

router = DefaultRouter()
router.register('tickets', TicketViewSet, basename='ticket')
router.register('articles', ArticleViewSet, basename='article')

urlpatterns = [
    path('auth/signup/', SignupView.as_view(), name='signup'),
    path('auth/login/', TokenObtainPairView.as_view(), name='login'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('auth/accept-invite/', accept_invite, name='accept_invite'),
    path('me/', me, name='me'),
    path('organization/', organization_settings, name='organization_settings'),
    path('agents/', agents, name='agents'),
    path('team/', team_overview, name='team_overview'),
    path('team/invite/', team_invite, name='team_invite'),
    path('team/members/<int:user_id>/', team_member_detail, name='team_member_detail'),
    path('team/invitations/<uuid:invite_id>/', team_invitation_revoke, name='team_invitation_revoke'),
    path('dashboard/', dashboard, name='dashboard'),
    path('', include(router.urls)),
]