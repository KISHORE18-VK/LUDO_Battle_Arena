"""Application configuration.

All configuration is loaded from environment variables (and a `.env` file when
present) using pydantic-settings. Secrets are never committed to the repository;
see ``backend/.env.example`` for the required keys.
"""

from functools import lru_cache

from pydantic import Field, model_validator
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
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173", env="CORS_ORIGINS"
    )

    # ------------------------------------------------------------------
    # Security
    # ------------------------------------------------------------------
    secret_key: str = Field(default="dev-secret-change-me", env="SECRET_KEY")
    algorithm: str = Field(default="HS256", env="ALGORITHM")
    access_token_expire_minutes: int = Field(
        default=30, env="ACCESS_TOKEN_EXPIRE_MINUTES"
    )
    # Persistent session lifetimes (refresh token rotation families).
    session_refresh_days: int = Field(default=30, env="SESSION_REFRESH_DAYS")
    session_purge_grace_days: int = Field(default=30, env="SESSION_PURGE_GRACE_DAYS")
    auth_event_ttl_days: int = Field(default=90, env="AUTH_EVENT_TTL_DAYS")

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
    default_time_limit_seconds: int = Field(default=0, env="DEFAULT_TIME_LIMIT_SECONDS")
    reconnect_window_seconds: int = Field(default=60, env="RECONNECT_WINDOW_SECONDS")
    sweeper_interval_seconds: float = Field(default=1.0, env="SWEEPER_INTERVAL_SECONDS")
    turn_timeout_seconds: int = Field(default=60, env="TURN_TIMEOUT_SECONDS")
    # AI pacing mirrors local pass-and-play: wait after a bot decision so the
    # client can finish the dice / coin animation before the next bot action.
    bot_roll_delay_seconds: float = Field(default=1.6, env="BOT_ROLL_DELAY_SECONDS")
    bot_move_delay_seconds: float = Field(default=2.8, env="BOT_MOVE_DELAY_SECONDS")

    # ------------------------------------------------------------------
    # Match lifecycle policies (Phase 4 production hardening)
    # ------------------------------------------------------------------
    offline_elimination_seconds: int = Field(default=300, env="OFFLINE_ELIMINATION_SECONDS")
    waiting_room_expiry_seconds: int = Field(default=600, env="WAITING_ROOM_EXPIRY_SECONDS")
    all_offline_abandon_seconds: int = Field(default=120, env="ALL_OFFLINE_ABANDON_SECONDS")
    max_match_duration_seconds: int = Field(default=7200, env="MAX_MATCH_DURATION_SECONDS")
    no_progress_timeout_seconds: int = Field(default=1800, env="NO_PROGRESS_TIMEOUT_SECONDS")

    # ------------------------------------------------------------------
    # Durable worker / realtime coordination
    # ------------------------------------------------------------------
    worker_enabled: bool = Field(default=True, env="WORKER_ENABLED")
    worker_interval_seconds: float = Field(default=1.0, env="WORKER_INTERVAL_SECONDS")
    worker_lease_seconds: int = Field(default=15, env="WORKER_LEASE_SECONDS")
    worker_job_retention_seconds: int = Field(default=86400, env="WORKER_JOB_RETENTION_SECONDS")
    in_process_sweeper_enabled: bool = Field(default=True, env="IN_PROCESS_SWEEPER_ENABLED")
    realtime_poll_interval_seconds: float = Field(default=0.75, env="REALTIME_POLL_INTERVAL_SECONDS")
    connection_lease_seconds: int = Field(default=30, env="CONNECTION_LEASE_SECONDS")

    # ------------------------------------------------------------------
    # Media / observability
    # ------------------------------------------------------------------
    avatar_max_bytes: int = Field(default=2 * 1024 * 1024, env="AVATAR_MAX_BYTES")
    log_json: bool = Field(default=False, env="LOG_JSON")
    error_event_ttl_days: int = Field(default=30, env="ERROR_EVENT_TTL_DAYS")

    @model_validator(mode="after")
    def validate_production_settings(self) -> "Settings":
        """Reject insecure or incomplete configuration before serving traffic."""
        if self.environment.lower() == "production":
            if self.debug:
                raise ValueError("Production requires DEBUG=false")
            if self.secret_key == "dev-secret-change-me" or len(self.secret_key) < 32:
                raise ValueError("Production requires SECRET_KEY with at least 32 characters")
            if not self.mongodb_url.strip() or self.mongodb_url == "mongodb://localhost:27017":
                raise ValueError("Production requires a configured MONGODB_URL")
            if not self.mongodb_database.strip():
                raise ValueError("Production requires MONGODB_DATABASE")
            origins = [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]
            if not origins or "*" in origins:
                raise ValueError("Production CORS_ORIGINS must list explicit frontend origins")
        return self

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


@lru_cache
def get_settings() -> Settings:
    """Return a cached settings instance.

    Caching ensures environment variables are parsed once and keeps tests
    deterministic (they can override via monkeypatching if needed).
    """
    return Settings()


settings = get_settings()
