#!/usr/bin/env python
"""Run Django management commands."""

import os
import sys


def main():
    os.environ.setdefault("DJANGO_SETTINGS_MODULE", "config.settings")
    try:
        from django.core.management import execute_from_command_line
    except ImportError as exc:
        raise ImportError(
            "Django is not available. Activate a Python 3.12–3.14 environment "
            "and install this project's dependencies."
        ) from exc
    execute_from_command_line(sys.argv)


if __name__ == "__main__":
    main()
