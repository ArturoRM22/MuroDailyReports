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

    def validate(self, attrs):
        """
        Instantiates an uncommitted model object and runs model-level .clean()
        so Django's validation errors are caught and returned as DRF 400 errors.
        """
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
