"""
config/urls.py — project-level URL routing
"""
from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('eld.urls')),
]
