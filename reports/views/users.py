from django.contrib.auth import update_session_auth_hash
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import User
from ..serializers import UserSerializer, SelfSerializer

# Clients naturally send back what a GET returned. Tolerate these.
ROUND_TRIP_FIELDS = {"id", "date_joined", "last_login"}

def serializer_class_for(request):
    """Owners see the full record; employees only their own, narrowed."""
    return UserSerializer if request.user.role == "owner" else SelfSerializer

class UserList(APIView):
    def get(self, request):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede consultar usuarios"},
                           status=status.HTTP_403_FORBIDDEN)
        users = User.objects.all()
        return Response(UserSerializer(users, many=True).data)

    def post(self, request):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede crear usuarios"},
                           status=status.HTTP_403_FORBIDDEN)
        ser = UserSerializer(data=request.data, context={"request": request})
        ser.is_valid(raise_exception=True)
        obj = ser.save()
        return Response(UserSerializer(obj).data, status=status.HTTP_201_CREATED)


class UserDetail(APIView):
    def get(self, request, pk):
        # Checked before the lookup: a 403 here must not confirm that the id exists.
        if request.user.role != "owner" and pk != request.user.pk:
            return Response({"detail": "Solo puedes consultar tu propio usuario."},
                            status=status.HTTP_403_FORBIDDEN)
        obj = get_object_or_404(User.objects.all(), pk=pk)
        return Response(serializer_class_for(request)(obj).data)

    def patch(self, request, pk):
        # Same gate as get(), run BEFORE the lookup.
        if request.user.role != "owner" and pk != request.user.pk:
            return Response({"detail": "Solo puedes editar tu propio usuario."},
                            status=status.HTTP_403_FORBIDDEN)

        obj = get_object_or_404(User.objects.all(), pk=pk)
        ser = serializer_class_for(request)(
            obj, data=request.data, partial=True, context={"request": request}
        )

        # DRF would silently DROP anything not writable -- including a
        # privilege-escalation attempt, which would come back as a 200.
        # Reject explicitly so the attempt is visible.
        writable = {n for n, f in ser.fields.items() if not f.read_only}
        keys = set(request.data) if isinstance(request.data, dict) else set()
        rejected = keys - writable - ROUND_TRIP_FIELDS
        if rejected:
            return Response(
                {"detail": "No tienes permiso para modificar: "
                           + ", ".join(sorted(rejected))},
                status=status.HTTP_400_BAD_REQUEST,
            )

        ser.is_valid(raise_exception=True)
        ser.save()

        # Without this, changing your OWN password logs you out on your very
        # next request -- Django stores a hash of it in the session.
        if request.user.pk == obj.pk:
            update_session_auth_hash(request, obj)

        return Response(ser.data)      # 200, not 201