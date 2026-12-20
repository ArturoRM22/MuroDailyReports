from decimal import Decimal, InvalidOperation
from types import SimpleNamespace

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import APIView

from ..calculations import (OWNER_ONLY_FIELDS, RESULT_FIELDS, calculate,
                            results_as_dict, validate_for_close)
from ..models import DailyReport
from ..permissions import scoped_branches
from ..serializers import DailyReportSerializer
from ..services import recalculate, settings_for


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
        obj = get_object_or_404(
            DailyReport.objects.filter(branch__in=scoped_branches(request.user)), pk=pk
        )

        # A closed report is frozen for everyone. The single exception is the
        # owner reopening it (status -> open, closed_at cleared); reopening
        # also recalculates, so the day starts fresh from its stored inputs.
        if obj.status == DailyReport.Status.CLOSED:
            if request.user.role != "owner" or request.data.get("status") != "open":
                return Response({"detail": "Este reporte está cerrado."},
                                status=status.HTTP_403_FORBIDDEN)
            ser = DailyReportSerializer(
                obj, data=request.data, partial=True, context={"request": request}
            )
            ser.is_valid(raise_exception=True)
            obj = ser.save(status="open", closed_at=None)
            return Response(DailyReportSerializer(recalculate(obj),
                                                  context={"request": request}).data)

        ser = DailyReportSerializer(
            obj, data=request.data, partial=True, context={"request": request}
        )
        ser.is_valid(raise_exception=True)

        if ser.validated_data.get("status") == DailyReport.Status.CLOSED:
            # Closing freezes the day: stricter than preview. Errors keep the
            # report open so they can be fixed.
            errors = validate_for_close(obj, overrides=ser.validated_data)
            if errors:
                return Response({"detail": "No se puede cerrar el reporte.",
                                 "errors": errors},
                                status=status.HTTP_400_BAD_REQUEST)
            with transaction.atomic():
                # Results are written while the row is still OPEN (the freeze
                # guard would refuse them afterwards); the status flip is a
                # second, fields-only write that the guard allows.
                obj = recalculate(ser.save())
                obj.status = DailyReport.Status.CLOSED
                obj.closed_at = timezone.now()
                obj.save(update_fields=["status", "closed_at"])
        else:
            obj = recalculate(ser.save())

        return Response(DailyReportSerializer(obj, context={"request": request}).data)

    def delete(self, request, pk):
        if request.user.role != "owner":
            return Response({"detail": "Solo el admnistrador puede eliminar reportes."},
                            status=status.HTTP_403_FORBIDDEN)

        obj = get_object_or_404(DailyReport.objects.all(), pk=pk)
        obj.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportCalculate(APIView):
    """
    POST /reports/calculate/ -- dry run for the live form.

    Takes the current (unsaved) form values plus unsaved expenses/orders
    lists, and returns the computed results. NOTHING is persisted.

    Tolerant on purpose: blank -> 0 (Excel convention), missing fields -> 0,
    so numbers appear while the form is half-typed. Only unparseable numbers
    or a date with no settings row give a 400.
    """

    def post(self, request):
        data = request.data if isinstance(request.data, dict) else {}

        branch_id = data.get("branch")
        date_str = data.get("report_date")
        if branch_id in (None, "") or date_str in (None, ""):
            return Response({"detail": "branch y report_date son obligatorios."},
                            status=status.HTTP_400_BAD_REQUEST)
        try:
            branch_id = int(branch_id)
        except (TypeError, ValueError):
            return Response({"detail": "Sucursal inválida."},
                            status=status.HTTP_400_BAD_REQUEST)
        report_date = parse_date(str(date_str))
        if report_date is None:
            return Response({"detail": "Formato de fecha inválido. Use AAAA-MM-DD."},
                            status=status.HTTP_400_BAD_REQUEST)

        # Scoped like every other lookup: another branch's id is not found.
        branch = get_object_or_404(scoped_branches(request.user), pk=branch_id)
        settings_row = settings_for(branch, report_date)
        if settings_row is None:
            return Response({"report_date": ["No existe una configuración vigente para esta fecha."]},
                            status=status.HTTP_400_BAD_REQUEST)

        # Tolerant numeric parse of every typed decimal field.
        values = {}
        for f in DailyReport._meta.concrete_fields:
            if f.name in RESULT_FIELDS or f.get_internal_type() != "DecimalField":
                continue
            try:
                values[f.name] = _tolerant_decimal(data.get(f.name))
            except (InvalidOperation, ValueError, TypeError):
                return Response({f.name: ["Valor numérico inválido."]},
                                status=status.HTTP_400_BAD_REQUEST)
        pseudo_report = SimpleNamespace(**values)

        try:
            expenses_total = sum((_tolerant_decimal(e.get("amount"))
                                  for e in data.get("expenses") or []), Decimal("0"))
            orders_total = sum((_tolerant_decimal(o.get("cost"))
                                for o in data.get("orders") or []), Decimal("0"))
        except (InvalidOperation, ValueError, TypeError, AttributeError):
            return Response({"detail": "Valores numéricos inválidos en gastos/pedidos."},
                            status=status.HTTP_400_BAD_REQUEST)

        results = calculate(pseudo_report, settings_row, expenses_total, orders_total)
        payload = results_as_dict(results)

        # Same rule as the serializer: employees never see the owner's numbers.
        if getattr(request.user, "role", None) != "owner":
            for name in OWNER_ONLY_FIELDS:
                payload.pop(name, None)
        return Response(payload)


def _tolerant_decimal(raw):
    """Blank -> 0. Anything unparseable raises (the view turns that into a 400)."""
    if raw is None or raw == "":
        return Decimal("0")
    return Decimal(str(raw))
