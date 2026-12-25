"""Application configuration.

All configuration is loaded from environment variables (and a `.env` file when
present) using pydantic-settings. Secrets are never committed to the repository;
see ``backend/.env.example`` for the required keys.
"""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings.

    Environment variables override the defaults below. A `.env` file located in
    the backend directory is loaded automatically by pydantic-settings.
    """

    # ------------------------------------------------------------------
    # Application
    # ------------------------------------------------------------------
    app_name: str = Field(default="Ludo Battle Arena", env="APP_NAME")
    app_version: str = Field(default="0.1.0", env="APP_VERSION")
    environment: str = Field(default="development", env="ENVIRONMENT")
    debug: bool = Field(default=False, env="DEBUG")

    # ------------------------------------------------------------------
    # API
    # ------------------------------------------------------------------
    api_v1_prefix: str = Field(default="/api/v1", env="API_V1_PREFIX")
    cors_origins: str = Field(default="*", env="CORS_ORIGINS")

    # ------------------------------------------------------------------
    # Security
    # ------------------------------------------------------------------
    secret_key: str = Field(default="dev-secret-change-me", env="SECRET_KEY")
    algorithm: str = Field(default="HS256", env="ALGORITHM")
    access_token_expire_minutes: int = Field(
        default=30, env="ACCESS_TOKEN_EXPIRE_MINUTES"
    )

    # ------------------------------------------------------------------
    # Database (MongoDB)
    # ------------------------------------------------------------------
    # NOTE: Connectivity is NOT verified at bootstrap. These values are only
    # used once the data layer is implemented in a later phase.
    mongodb_url: str = Field(
        default="mongodb://localhost:27017", env="MONGODB_URL"
    )
    mongodb_database: str = Field(
        default="ludo_battle_arena", env="MONGODB_DATABASE"
    )

    # ------------------------------------------------------------------
    # Game engine (six-house adopted baseline)
    # ------------------------------------------------------------------
    max_players_per_game: int = Field(default=4, env="MAX_PLAYERS_PER_GAME")
    min_players_per_game: int = Field(default=2, env="MIN_PLAYERS_PER_GAME")
    dice_sides: int = Field(default=6, env="DICE_SIDES")
    default_time_limit_seconds: int = Field(default=5400, env="DEFAULT_TIME_LIMIT_SECONDS")
    reconnect_window_seconds: int = Field(default=60, env="RECONNECT_WINDOW_SECONDS")
    sweeper_interval_seconds: float = Field(default=1.0, env="SWEEPER_INTERVAL_SECONDS")

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


@lru_cache
def get_settings() -> Settings:
    """Return a cached settings instance.

    Caching ensures environment variables are parsed once and keeps tests
    deterministic (they can override via monkeypatching if needed).
    """
    return Settings()


settings = get_settings()
