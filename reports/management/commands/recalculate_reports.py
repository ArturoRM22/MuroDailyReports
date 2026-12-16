"""
Recalculates the stored result columns of daily reports.

Why it exists: stored results don't update themselves. This command is for
- formula fixes after reports exist,
- populating the result columns of pre-existing rows,
- historical imports (inputs written without calculate()).

It writes via queryset .update(), deliberately bypassing DailyReport.save():
closed reports are frozen for every normal code path, and this command is the
one deliberate exception -- loud, logged, and opt-in per run.
"""
from datetime import date
from decimal import Decimal

from django.core.management.base import BaseCommand, CommandError
from django.db.models import Sum

from reports.calculations import RESULT_FIELDS, calculate, results_as_dict
from reports.models import DailyReport

ZERO = Decimal("0")


class Command(BaseCommand):
    help = "Recalcula las columnas de resultados de los reportes diarios."

    def add_arguments(self, parser):
        parser.add_argument("--branch", type=int, help="PK de la sucursal.")
        parser.add_argument("--from", dest="date_from", help="Fecha inicial (AAAA-MM-DD).")
        parser.add_argument("--to", dest="date_to", help="Fecha final (AAAA-MM-DD).")
        parser.add_argument(
            "--include-closed", action="store_true",
            help="Incluye reportes CERRADOS (reescribe historia: se registra cada cambio).",
        )

    def handle(self, *args, **options):
        date_from = self._parse_date(options["date_from"], "--from")
        date_to = self._parse_date(options["date_to"], "--to")

        qs = DailyReport.objects.select_related("branch_settings")
        if options["branch"]:
            qs = qs.filter(branch_id=options["branch"])
        if date_from:
            qs = qs.filter(report_date__gte=date_from)
        if date_to:
            qs = qs.filter(report_date__lte=date_to)

        changed = 0
        skipped_closed = 0
        for report in qs.iterator():
            is_closed = report.status == DailyReport.Status.CLOSED
            if is_closed and not options["include_closed"]:
                skipped_closed += 1
                continue

            expenses_total = report.expenses.aggregate(t=Sum("amount"))["t"] or ZERO
            orders_total = report.orders.aggregate(t=Sum("cost"))["t"] or ZERO
            new_values = results_as_dict(calculate(
                report, report.branch_settings, expenses_total, orders_total,
            ))
            warnings = new_values.pop("warnings", [])

            differences = {
                name: (getattr(report, name), new_values[name])
                for name in RESULT_FIELDS
                if getattr(report, name) != new_values[name]
            }
            if not differences:
                continue

            # queryset .update(): no save(), no signals -- the one deliberate
            # path that can rewrite a closed report.
            DailyReport.objects.filter(pk=report.pk).update(**new_values)
            changed += 1

            old_diff, new_diff = differences.get(
                "difference", (report.difference, report.difference)
            )
            self.stdout.write(self.style.WARNING(
                f"{report.pk} {report.branch} {report.report_date} [{report.status}]: "
                f"difference {old_diff} -> {new_diff} "
                f"({len(differences)} campo(s) cambiado(s))"
            ))
            for warning in warnings:
                self.stdout.write(f"    aviso: {warning}")

        self.stdout.write(self.style.SUCCESS(
            f"{changed} reporte(s) recalculado(s); {skipped_closed} cerrado(s) omitido(s)."
        ))

    def _parse_date(self, raw, flag):
        if not raw:
            return None
        parsed = date.fromisoformat(raw)
        return parsed
