from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import BranchSettings
from ..permissions import scoped_branches
from ..serializers import BranchSettingsSerializer


class BranchSettingsList(APIView):
    def get(self, request):
        qs = BranchSettings.objects.filter(branch__in=scoped_branches(request.user))
        return Response(BranchSettingsSerializer(qs, many=True).data)

    def post(self, request):
        if request.user.role != "owner":
            return Response({"detail": "No tienes permisos para crear configuraciones."}, status=status.HTTP_403_FORBIDDEN)
        ser = BranchSettingsSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        obj = ser.save()
        return Response(BranchSettingsSerializer(obj).data, status=status.HTTP_201_CREATED)