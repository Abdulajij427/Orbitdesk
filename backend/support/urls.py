from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .views import ArticleViewSet, SignupView, TicketViewSet, agents, dashboard, me

router = DefaultRouter()
router.register('tickets', TicketViewSet, basename='ticket')
router.register('articles', ArticleViewSet, basename='article')

urlpatterns = [
    path('auth/signup/', SignupView.as_view(), name='signup'),
    path('auth/login/', TokenObtainPairView.as_view(), name='login'),
    path('auth/refresh/', TokenRefreshView.as_view(), name='token_refresh'),
    path('me/', me, name='me'),
    path('agents/', agents, name='agents'),
    path('dashboard/', dashboard, name='dashboard'),
    path('', include(router.urls)),
]
