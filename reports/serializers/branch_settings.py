from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers

from ..models import BranchSettings


class BranchSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = BranchSettings
        fields = [
            "id", "branch", "effective_from",
            "nixtamal_can_kg", "corn_sack_kg", "corn_yield",
            "maseca_sack_kg", "maseca_yield",
            "harina_sack_kg", "harina_yield",
            "default_tortilla_price", "default_taco_rate",
            "default_restaurant_rate", "default_masa_price",
            "aluminio_rate", "kilo25_rate", "masa_out_rate"
        ]
        read_only_fields = ["id"]
        # The auto-generated UniqueTogetherValidator would answer in English
        # (non_field_errors); validate() below returns a Spanish message on
        # the effective_from field instead.
        validators = []

    def validate(self, attrs):
        """
        Instantiates an uncommitted model object and runs model-level .clean()
        so Django's validation errors are caught and returned as DRF 400 errors.
        """
        # The unique constraint would otherwise surface as a 500 IntegrityError.
        branch = attrs.get("branch", getattr(self.instance, "branch", None))
        effective_from = attrs.get("effective_from", getattr(self.instance, "effective_from", None))
        if branch is not None and effective_from is not None:
            existing = BranchSettings.objects.filter(
                branch=branch, effective_from=effective_from
            )
            if self.instance is not None:
                existing = existing.exclude(pk=self.instance.pk)
            if existing.exists():
                raise serializers.ValidationError({
                    "effective_from": "Ya existe una configuración para esta sucursal en esa fecha."
                })

        # Create a temporary instance with the incoming data
        instance = BranchSettings(**attrs)
        try:
            instance.clean()
        except DjangoValidationError as e:
            # Convert Django validation error into a DRF ValidationError
            if hasattr(e, 'message_dict'):
                raise serializers.ValidationError(e.message_dict)
            raise serializers.ValidationError(e.messages)

        return attrs
