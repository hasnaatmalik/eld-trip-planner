"""
eld/serializers.py

DRF serializers for the plan-trip endpoint.
"""
from rest_framework import serializers


class PlanTripRequestSerializer(serializers.Serializer):
    current_location = serializers.CharField(max_length=300)
    pickup_location = serializers.CharField(max_length=300)
    dropoff_location = serializers.CharField(max_length=300)
    current_cycle_used = serializers.FloatField(min_value=0.0, max_value=70.0)
