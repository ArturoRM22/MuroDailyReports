from django.urls import path
from . import views
from rest_framework.authtoken.views import obtain_auth_token

app_name = "reports"

urlpatterns = [
    path("auth/login/", views.LoginView.as_view(), name="auth-login"),
    path("auth/logout/", views.LogoutView.as_view(), name="auth-logout"),
    path("branches/", views.BranchList.as_view(), name="branch-list"),
    path("branches/<int:pk>/", views.BranchDetail.as_view(), name="branch-detail"),
    path("users/", views.UserList.as_view(), name="user-list"),
    path("users/me/", views.MeView.as_view(), name="user-me"),
    path("users/<int:pk>/", views.UserDetail.as_view(), name="user-detail"),
    path("branch_settings/", views.BranchSettingsList.as_view(), name="branch_settings-list"),
    # Preview: declared before the <int:pk> routes for readability (the int
    # converter wouldn't match "calculate" anyway).
    path("reports/calculate/", views.ReportCalculate.as_view(), name="report-calculate"),
    path("reports/", views.ReportList.as_view(), name="daily_reports-list"),
    path("reports/<int:pk>/", views.ReportDetail.as_view(), name="daily_reports-detail"),
    path("reports/<int:report_pk>/expenses/", views.ExpenseList.as_view(), name="expenses-list"),
    path("reports/<int:report_pk>/expenses/<int:pk>/", views.ExpenseDetail.as_view(), name="expense-detail"),
    path("reports/<int:report_pk>/orders/", views.OrderList.as_view(), name="order-list"),
    path("reports/<int:report_pk>/orders/<int:pk>/", views.OrderDetail.as_view(), name="order-detail"),
    path("api-token-auth/", obtain_auth_token),
]
