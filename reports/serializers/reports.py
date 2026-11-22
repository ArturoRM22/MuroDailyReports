from rest_framework import serializers

from ..models import BranchSettings, DailyReport


def settings_for(branch, report_date):
    """Latest settings row effective on report_date (None if no row exists)."""
    return BranchSettings.objects.filter(
        branch=branch, effective_from__lte=report_date,
    ).order_by("-effective_from").first()


class DailyReportSerializer(serializers.ModelSerializer):
    PRICE_DEFAULTS = {
        "tortilla_price": "default_tortilla_price",
        "taco_rate": "default_taco_rate",
        "restaurant_rate": "default_restaurant_rate",
        "masa_price": "default_masa_price",
    }

    class Meta:
        model = DailyReport
        fields = "__all__"

        read_only_fields = [
            "id",
            "branch_settings",
            "created_by",
            "created_at",
            "updated_at",
            "closed_at",

            # Calculated fields
            "production_kg",
            "expected_sales",
            "actual_sales",
            "difference",
        ]

    def create(self, validated_data):
        branch = validated_data["branch"]
        report_date = validated_data["report_date"]

        # The settings row is never chosen by the client: it is the row
        # in effect on that date for that branch.
        row = settings_for(branch, report_date)
        if row is None:
            raise serializers.ValidationError(
                {"report_date": "No existe una configuración vigente para esta fecha."}
            )

        validated_data["branch_settings"] = row
        for price_field, default_field in self.PRICE_DEFAULTS.items():
            if price_field not in validated_data:          # client sent it -> leave as-is
                validated_data[price_field] = getattr(row, default_field)
        return super().create(validated_data)

    def update(self, instance, validated_data):
        # Branch is immutable: settings resolution is per-branch, so a branch
        # change would silently mix settings rows from two branches.
        if validated_data.get("branch", instance.branch) != instance.branch:
            raise serializers.ValidationError(
                {"branch": "La sucursal no se puede cambiar."}
            )

        # Re-resolve settings only if the day moved.
        new_date = validated_data.get("report_date", instance.report_date)
        if new_date != instance.report_date:
            row = settings_for(instance.branch, new_date)
            if row is None:
                raise serializers.ValidationError(
                    {"report_date": "No existe una configuración vigente para esta fecha."}
                )
            instance.branch_settings = row

        return super().update(instance, validated_data)
