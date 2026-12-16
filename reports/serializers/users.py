from django.contrib.auth.password_validation import validate_password
from rest_framework import serializers

from ..models import User


class UserSerializer(serializers.ModelSerializer):
    # write_only -> accepted as input, never serialized into a response.
    # required=False so PATCH can omit it; create() is where it's enforced.
    password = serializers.CharField(
        write_only=True,
        required=False,
        style={"input_type": "password"},
    )

    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "last_name", "email",
            "role", "branch", "is_active", "password",
            "date_joined", "last_login",
        ]
        read_only_fields = ["id", "date_joined", "last_login"]

    def validate_password(self, value):
        # DRF calls this because the field is named `password`. Inside the
        # method `validate_password` resolves to the django import, not to
        # this method -- method names live on the class, not in module scope.
        validate_password(value, user=self.instance)
        return value

    def validate(self, attrs):
        # attrs lacks keys the client omitted; fall back to the instance
        # (or the model default) so PATCH with one field still checks the pair.
        role = attrs.get("role", self.instance.role if self.instance else User.Role.EMPLOYEE)
        branch = attrs.get("branch", self.instance.branch if self.instance else None)

        if role == User.Role.EMPLOYEE and branch is None:
            raise serializers.ValidationError(
                {"branch": "Un empleado debe tener una sucursal asignada."}
            )   
        return attrs

    def create(self, validated_data):
        password = validated_data.pop("password", None)
        if not password:
            raise serializers.ValidationError({"password": "This field is required."})
        user = User(**validated_data)
        # At field-validation time self.instance was None, so the "too
        # similar to username" check was skipped. The username exists now.
        validate_password(password, user=user)
        user.set_password(password)   # hashes. make_password() only RETURNS one.
        user.save()
        return user

    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        if password:
            instance.set_password(password)
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        return instance


class SelfSerializer(UserSerializer):
    """What an employee may see and change about their own record."""

    class Meta(UserSerializer.Meta):
        fields = [
            "id", "username", "first_name", "last_name", "email",
            "role", "branch", "password",
        ]
        # role/branch/username stay READABLE -- React needs to know if you're
        # an owner to render the right UI -- but they cannot be written.
        read_only_fields = ["id", "username", "role", "branch"]
