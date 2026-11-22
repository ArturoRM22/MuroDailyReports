from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import DailyReport
from ..permissions import scoped_branches
from ..serializers import ExpenseSerializer


class ExpenseList(APIView):
    def get(self, request, report_pk):
        report = get_object_or_404(
            DailyReport.objects.filter(branch__in=scoped_branches(request.user)), pk=report_pk
        )
        return Response(ExpenseSerializer(report.expenses.all(), many=True).data)

    def post(self, request, report_pk):
        report = get_object_or_404(
            DailyReport.objects.filter(branch__in=scoped_branches(request.user)), pk=report_pk
        )
        if report.status == DailyReport.Status.CLOSED:
            return Response({"detail": "Este reporte está cerrado."},
                            status=status.HTTP_403_FORBIDDEN)

        ser = ExpenseSerializer(data=request.data, context={"request": request})
        ser.is_valid(raise_exception=True)
        obj = ser.save(report=report)          # injected, never client-chosen
        return Response(ExpenseSerializer(obj).data, status=status.HTTP_201_CREATED)