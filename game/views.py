from django.conf import settings
from django.http import HttpResponse
from django.shortcuts import render
from django.views.decorators.http import require_safe


@require_safe
def index(request):
    """Serve the game UI; the contract alone generates game outcomes."""
    return render(request, "game/index.html", {"stellar_config": settings.STELLAR_CONFIG})


@require_safe
def health(request):
    """Let the web host verify the Django process is responding."""
    return HttpResponse("ok", content_type="text/plain")
