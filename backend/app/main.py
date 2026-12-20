from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import auth, health, repositories, reviews, webhooks
from app.core.config import Settings, get_settings
from app.core.logging import configure_logging, get_logger
from app.infrastructure.database import close_postgres_pool, create_postgres_pool, init_db
from app.infrastructure.rabbitmq import close_event_publisher, create_event_publisher
from app.infrastructure.redis import close_redis_client, create_redis_client

logger = get_logger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    settings: Settings = app.state.settings
    configure_logging(settings)

    if settings.demo_mode:
        if settings.app_env not in {"local", "development", "test"}:
            raise RuntimeError("Demo mode is only available in local development.")
        from app.infrastructure.demo import DemoEventPublisher, MemoryReviewRepository

        app.state.review_repository = MemoryReviewRepository()
        app.state.event_publisher = DemoEventPublisher(app.state.review_repository)
        yield
        await app.state.event_publisher.close()
        return

    logger.info("application_starting", app_name=settings.app_name, environment=settings.app_env)
    app.state.settings = settings
    app.state.postgres_pool = await create_postgres_pool(settings)
    from app.infrastructure.postgres_repository import PostgresReviewRepository

    app.state.review_repository = PostgresReviewRepository(app.state.postgres_pool)
    await init_db(app.state.postgres_pool)
    app.state.redis_client = create_redis_client(settings)
    app.state.event_publisher = await create_event_publisher(settings)

    try:
        yield
    finally:
        logger.info("application_stopping")
        await close_event_publisher(app.state.event_publisher)
        await close_redis_client(app.state.redis_client)
        await close_postgres_pool(app.state.postgres_pool)


def create_app(settings: Settings | None = None) -> FastAPI:
    app_settings = settings or get_settings()
    configure_logging(app_settings)

    app = FastAPI(
        title=app_settings.app_name,
        version=app_settings.app_version,
        debug=app_settings.app_debug,
        lifespan=lifespan,
    )
    app.state.settings = app_settings
    app.dependency_overrides[get_settings] = lambda: app_settings

    # Enable CORS
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[app_settings.frontend_url.rstrip("/")],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router, tags=["health"])
    app.include_router(health.router, prefix=app_settings.api_v1_prefix, tags=["health"])
    app.include_router(webhooks.router, prefix=app_settings.api_v1_prefix, tags=["webhooks"])
    app.include_router(reviews.router, prefix=app_settings.api_v1_prefix, tags=["reviews"])
    app.include_router(auth.router, prefix=app_settings.api_v1_prefix, tags=["auth"])
    app.include_router(
        repositories.router, prefix=app_settings.api_v1_prefix, tags=["repositories"]
    )

    @app.get(f"{app_settings.api_v1_prefix}/config")
    async def public_config():
        return {
            "demo_mode": app_settings.demo_mode,
            "local_login": app_settings.app_env in {"local", "development", "test"}
            and app_settings.github_client_id in {None, "mock-client-id"},
            "version": app_settings.app_version,
        }

    return app


app = create_app()
