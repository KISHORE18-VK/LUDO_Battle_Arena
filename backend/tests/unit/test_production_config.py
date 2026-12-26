"""Production settings validation tests."""

import pytest
from pydantic import ValidationError

from app.core.config import Settings


def test_development_settings_keep_local_defaults():
    settings = Settings(_env_file=None)
    assert settings.mongodb_url == "mongodb://localhost:27017"
    assert "http://localhost:5173" in settings.cors_origins


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"secret_key": "short"}, "SECRET_KEY"),
        ({"mongodb_url": "mongodb://localhost:27017"}, "MONGODB_URL"),
        ({"cors_origins": "*"}, "CORS_ORIGINS"),
        ({"mongodb_database": ""}, "MONGODB_DATABASE"),
    ],
)
def test_production_settings_reject_missing_or_insecure_values(overrides, message):
    values = {
        "environment": "production",
        "secret_key": "s" * 40,
        "mongodb_url": "mongodb+srv://user:password@example.mongodb.net",
        "mongodb_database": "ludo_battle_arena",
        "cors_origins": "https://ludo.example",
        **overrides,
    }
    with pytest.raises(ValidationError, match=message):
        Settings(_env_file=None, **values)


def test_production_settings_accept_explicit_secure_configuration():
    settings = Settings(
        _env_file=None,
        environment="production",
        secret_key="s" * 40,
        mongodb_url="mongodb+srv://user:password@example.mongodb.net",
        mongodb_database="ludo_battle_arena",
        cors_origins="https://ludo.example",
    )
    assert settings.environment == "production"
