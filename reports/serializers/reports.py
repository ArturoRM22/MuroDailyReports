from rest_framework import serializers

from ..calculations import OWNER_ONLY_FIELDS, RESULT_FIELDS
from ..models import DailyReport
from ..services import recalculate, settings_for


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

            # Calculated server-side; the client can never send them.
            *RESULT_FIELDS,
        ]

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        # Employees must not see the money the day *should* have made: with
        # expected_sales/difference visible they could tune inputs until the
        # difference reads zero. Enforced server-side, so it holds for every
        # response: list, detail, create, update.
        if request is not None and getattr(request.user, "role", None) != "owner":
            for name in OWNER_ONLY_FIELDS:
                data.pop(name, None)
        return data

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

        obj = super().create(validated_data)
        return recalculate(obj)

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

        obj = super().update(instance, validated_data)
        return recalculate(obj)
