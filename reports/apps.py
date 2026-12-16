from django.apps import AppConfig


class ReportsConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'reports'

    def ready(self):
        # Connect the Expense/Order signals that keep report results fresh.
        from . import signals  # noqa: F401
