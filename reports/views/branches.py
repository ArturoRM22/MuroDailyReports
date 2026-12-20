



from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import Branch
from ..permissions import scoped_branches
from ..serializers import BranchSerializer


class BranchList(APIView):
    def get(self, request):
        qs = scoped_branches(request.user)
        return Response(BranchSerializer(qs, many=True).data)

    def post(self, request):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede crear sucursales."},
                            status=status.HTTP_403_FORBIDDEN)
        ser = BranchSerializer(data=request.data)
        ser.is_valid(raise_exception=True)      # ← without this, bad input = 500
        obj = ser.save()
        return Response(BranchSerializer(obj).data, status=status.HTTP_201_CREATED)


class BranchDetail(APIView):
    def get(self, request, pk):
        obj = get_object_or_404(scoped_branches(request.user), pk=pk)
        return Response(BranchSerializer(obj).data)

    def patch(self, request, pk):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede editar sucursales."},
                            status=status.HTTP_403_FORBIDDEN)
        obj = get_object_or_404(Branch.objects.all(), pk=pk)

        ser = BranchSerializer(
            obj, data=request.data, partial=True, context={"request": request}
        )
        ser.is_valid(raise_exception=True)

        obj = ser.save()

        return Response(BranchSerializer(obj, context={"request": request}).data)

    def delete(self, request, pk):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede eliminar sucursales."},
                            status=status.HTTP_403_FORBIDDEN)
        obj = get_object_or_404(Branch.objects.all(), pk=pk)
        obj.is_active = False                  # soft delete, see below
        obj.save()
        return Response(status=status.HTTP_204_NO_CONTENT)