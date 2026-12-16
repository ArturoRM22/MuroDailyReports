from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..models import DailyReport, Expense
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


class ExpenseDetail(APIView):
    """Per-row edit/delete. The scope filter IS the ownership check."""

    def _get(self, request, report_pk, pk):
        return get_object_or_404(
            Expense.objects.filter(
                report__branch__in=scoped_branches(request.user), report_id=report_pk
            ),
            pk=pk,
        )

    def get(self, request, report_pk, pk):
        return Response(ExpenseSerializer(self._get(request, report_pk, pk)).data)

    def patch(self, request, report_pk, pk):
        obj = self._get(request, report_pk, pk)
        if obj.report.status == DailyReport.Status.CLOSED:
            return Response({"detail": "Este reporte está cerrado."},
                            status=status.HTTP_403_FORBIDDEN)
        ser = ExpenseSerializer(obj, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        obj = ser.save()      # post_save signal recalculates the parent report
        return Response(ExpenseSerializer(obj).data)

    def delete(self, request, report_pk, pk):
        obj = self._get(request, report_pk, pk)
        if obj.report.status == DailyReport.Status.CLOSED:
            return Response({"detail": "Este reporte está cerrado."},
                            status=status.HTTP_403_FORBIDDEN)
        obj.delete()          # post_delete signal recalculates the parent report
        return Response(status=status.HTTP_204_NO_CONTENT)
