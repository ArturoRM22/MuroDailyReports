"""
Any Expense/Order write (API, admin, shell) must leave the parent report's
stored results consistent. The signals funnel everything through
services.recalculate(), which no-ops for CLOSED reports.
"""
from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from .models import DailyReport, Expense, Order
from .services import recalculate


@receiver(post_save, sender=Expense)
@receiver(post_delete, sender=Expense)
@receiver(post_save, sender=Order)
@receiver(post_delete, sender=Order)
def recalculate_parent_report(sender, instance, **kwargs):
    report_id = instance.report_id
    if report_id is None:
        return
    # A cascade delete of the parent fires child post_delete signals; skip
    # when the parent row is already gone (or mid-delete).
    if not DailyReport.objects.filter(pk=report_id).exists():
        return
    recalculate(DailyReport.objects.get(pk=report_id))
