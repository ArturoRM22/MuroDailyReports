from django.contrib.auth import authenticate, login, logout
from django.middleware.csrf import get_token
from rest_framework import status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from ..serializers import SelfSerializer


class LoginView(APIView):
    """
    POST /api/auth/login/ -- session login for the SPA.

    Returns the user (role/branch included) so the frontend can render the
    right UI immediately, and sets the sessionid + csrftoken cookies.
    """

    # authentication_classes = [] keeps a stale/expired session cookie from
    # tripping SessionAuthentication's CSRF check on the login request itself.
    authentication_classes = []
    permission_classes = [AllowAny]

    def post(self, request):
        username = request.data.get("username")
        password = request.data.get("password")
        if not username or not password:
            return Response({"detail": "Usuario y contraseña son obligatorios."},
                            status=status.HTTP_400_BAD_REQUEST)

        user = authenticate(request, username=username, password=password)
        if user is None:
            # Same message for unknown user and wrong password: don't let
            # the login form reveal which usernames exist.
            return Response({"detail": "Usuario o contraseña incorrectos."},
                            status=status.HTTP_400_BAD_REQUEST)

        login(request, user)          # sets sessionid; rotates the CSRF token
        get_token(request)            # make sure the csrftoken cookie is sent
        return Response(SelfSerializer(user).data)


class LogoutView(APIView):
    """POST /api/auth/logout/ -- ends the session (204, nothing to return)."""

    def post(self, request):
        logout(request)
        return Response(status=status.HTTP_204_NO_CONTENT)


class MeView(APIView):
    """
    GET /api/users/me/ -- who am I?

    Employees get 403 on /users/, so this is the only way the SPA learns its
    own role and branch on a page reload. Also refreshes the CSRF cookie so
    the first PATCH after a reload works.
    """

    def get(self, request):
        get_token(request)
        return Response(SelfSerializer(request.user).data)
