from django.shortcuts import render
from django.views.decorators.http import require_safe


@require_safe
def index(request):
    """Show the development page; no game outcomes are generated here."""
    return render(request, "game/index.html")
