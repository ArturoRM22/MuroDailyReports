"""
DB-touching orchestration around the pure calculation module.

recalculate() is the ONLY function allowed to write the result columns. It
refuses to touch CLOSED reports: closed days are frozen. The single exception
is the recalculate_reports management command, which writes via queryset
.update() (bypassing save()) and logs every change it makes.
"""
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum

from .calculations import apply_results, calculate
from .models import BranchSettings, DailyReport

ZERO = Decimal("0")


def settings_for(branch, report_date):
    """Latest settings row effective on report_date (None if no row exists)."""
    return BranchSettings.objects.filter(
        branch=branch, effective_from__lte=report_date,
    ).order_by("-effective_from").first()


def child_totals(report):
    """Sum of the child tables (0 when there are no rows)."""
    expenses_total = report.expenses.aggregate(total=Sum("amount"))["total"] or ZERO
    orders_total = report.orders.aggregate(total=Sum("cost"))["total"] or ZERO
    return expenses_total, orders_total


def recalculate(report, *, force=False):
    """
    Recompute the result columns from the stored inputs and children, then
    persist. No-op for CLOSED reports unless force=True -- only the close gate
    uses force, at the moment the day is being closed.
    """
    if report.status == DailyReport.Status.CLOSED and not force:
        return report
    with transaction.atomic():
        locked = (DailyReport.objects.select_for_update()
                  .select_related("branch_settings").get(pk=report.pk))
        if locked.status == DailyReport.Status.CLOSED and not force:
            return locked
        expenses_total, orders_total = child_totals(locked)
        results = calculate(locked, locked.branch_settings, expenses_total, orders_total)
        apply_results(locked, results)
        locked.save()
        return locked
