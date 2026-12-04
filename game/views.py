from django.conf import settings
from django.shortcuts import render
from django.views.decorators.http import require_safe


@require_safe
def index(request):
    """Serve the game UI; the contract alone generates game outcomes."""
    return render(request, "game/index.html", {"stellar_config": settings.STELLAR_CONFIG})
