"""Application logging configuration.

Configures Python's standard logging module with a JSON-friendly, structured
format. Log level is controlled via the ``LOG_LEVEL`` environment variable
(default ``INFO``). Sensitive data (tokens, passwords) must never be logged.
"""

import logging
import sys


def configure_logging() -> None:
    """Configure root logging once at application startup."""
    level_name = __import__("os").environ.get("LOG_LEVEL", "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)

    logging.basicConfig(
        level=level,
        format="%(asctime)s %(levelname)s %(name)s %(message)s",
        stream=sys.stdout,
    )


def get_logger(name: str) -> logging.Logger:
    """Return a logger for the given module name."""
    return logging.getLogger(name)
