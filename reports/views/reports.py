from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import DailyReport
from ..permissions import scoped_branches
from ..serializers import DailyReportSerializer


class ReportList(APIView):
    def get(self, request):
        qs = DailyReport.objects.filter(branch__in=scoped_branches(request.user))

        # ?branch=<id> — only your own scope, otherwise don't leak existence
        branch_id = request.query_params.get("branch")
        if branch_id is not None:
            if not scoped_branches(request.user).filter(pk=branch_id).exists():
                return Response({"detail": "No tienes acceso a esta sucursal."},
                                status=status.HTTP_403_FORBIDDEN)
            qs = qs.filter(branch_id=branch_id)

        # ?date=YYYY-MM-DD
        date_str = request.query_params.get("date")
        if date_str is not None:
            d = parse_date(date_str)
            if d is None:
                return Response({"detail": "Formato de fecha inválido. Use AAAA-MM-DD."},
                                status=status.HTTP_400_BAD_REQUEST)
            qs = qs.filter(report_date=d)

        return Response(DailyReportSerializer(qs, many=True,
                                              context={"request": request}).data)

    def post(self, request):
        data = request.data

        if request.user.role == "employee":
            my_branch = request.user.branch
            if my_branch is None:
                return Response({"detail": "No tienes sucursal asignada."},
                                status=status.HTTP_403_FORBIDDEN)
            sent = request.data.get("branch")
            if sent is not None and sent != my_branch.pk:
                return Response({"detail": "Solo puedes crear reportes de tu sucursal."},
                                status=status.HTTP_403_FORBIDDEN)
            # Branch stays writable in the serializer so owners can choose it,
            # but here we force it BEFORE validation...
            data = request.data.copy()
            data["branch"] = my_branch.pk

        if "branch" not in data:
            return Response({"detail": "La sucursal es obligatoria."},
                            status=status.HTTP_400_BAD_REQUEST)

        ser = DailyReportSerializer(data=data, context={"request": request})
        ser.is_valid(raise_exception=True)

        # ...which is what lets the (branch, report_date) check happen with the
        # real branch. Only relevant for employees: with branch injected via
        # save(), DRF's validator would never see it.
        dup = DailyReport.objects.filter(
            branch=ser.validated_data["branch"],
            report_date=ser.validated_data["report_date"],
        ).exists()
        if dup:
            return Response({"detail": "Ya existe un reporte para esta sucursal en esta fecha."},
                            status=status.HTTP_400_BAD_REQUEST)

        obj = ser.save(created_by=request.user)
        return Response(DailyReportSerializer(obj, context={"request": request}).data,
                        status=status.HTTP_201_CREATED)

class ReportDetail(APIView):
    def get(self, request, pk):
        # The scope filter is part of the lookup: an id from another branch
        # is simply "not found" -- never leaked.
        obj = get_object_or_404(
            DailyReport.objects.filter(branch__in=scoped_branches(request.user)), pk=pk
        )
        return Response(DailyReportSerializer(obj, context={"request": request}).data)
    
    def patch(self, request, pk):
        obj = get_object_or_404(DailyReport.objects.filter(branch__in=scoped_branches(request.user)), pk=pk)

        # Locked before we even look at the body: editing a closed report
        # (or re-opening it) is forbidden, whatever the payload says.
        if obj.status == DailyReport.Status.CLOSED:
            return Response({"detail": "Este reporte está cerrado."},
                            status=status.HTTP_403_FORBIDDEN)

        ser = DailyReportSerializer(
            obj, data=request.data, partial=True, context={"request": request}
        )
        ser.is_valid(raise_exception=True)

        # Closing stamps closed_at. save() kwargs are merged into
        # validated_data, so ModelSerializer.update() sets the field for us
        # even though it's read-only.
        if ser.validated_data.get("status") == DailyReport.Status.CLOSED:
            obj = ser.save(closed_at=timezone.now())
        else:
            obj = ser.save()

        return Response(DailyReportSerializer(obj, context={"request": request}).data)

    def delete(self, request, pk):
        if(request.user.role != "owner"):
            return Response({"detail": "Solo el dueño puede eliminar reportes."}, status=status.HTTP_403_FORBIDDEN)

        obj = get_object_or_404(DailyReport.objects.all(), pk=pk)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)  