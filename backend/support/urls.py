from django.urls import include, path
from rest_framework.routers import DefaultRouter
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView
from .views import SignupView, TicketViewSet, ArticleViewSet, dashboard, me
router = DefaultRouter(); router.register('tickets', TicketViewSet, basename='ticket'); router.register('articles', ArticleViewSet, basename='article')
urlpatterns = [path('auth/signup/', SignupView.as_view()), path('auth/login/', TokenObtainPairView.as_view()), path('auth/refresh/', TokenRefreshView.as_view()), path('me/', me), path('dashboard/', dashboard), path('', include(router.urls))]
