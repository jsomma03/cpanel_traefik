import logging
import time

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.exc import OperationalError

from app.api import auth, configs, instances, observability, publish, tls, users
from app.core.config import settings
from app.core.security import hash_password
from app.db import Base, SessionLocal, engine
from app.models import User

logger = logging.getLogger("uvicorn")

app = FastAPI(title="cPanel Traefik", docs_url="/api/docs", openapi_url="/api/openapi.json")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(instances.router, prefix="/api")
app.include_router(configs.router, prefix="/api")
app.include_router(publish.router, prefix="/api")
app.include_router(observability.router, prefix="/api")
app.include_router(tls.router, prefix="/api")
app.include_router(users.router, prefix="/api")


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.on_event("startup")
def startup():
    # Espera a Postgres y crea el esquema + usuario admin inicial
    for attempt in range(30):
        try:
            Base.metadata.create_all(bind=engine)
            # Migración liviana: columnas agregadas después del create_all inicial
            with engine.begin() as conn:
                conn.exec_driver_sql(
                    "ALTER TABLE instances ADD COLUMN IF NOT EXISTS cert_resolvers VARCHAR(255)"
                )
                conn.exec_driver_sql(
                    "ALTER TABLE instances ADD COLUMN IF NOT EXISTS api_auth_type VARCHAR(16)"
                )
                conn.exec_driver_sql(
                    "ALTER TABLE instances ADD COLUMN IF NOT EXISTS api_auth_credentials VARCHAR(512)"
                )
            break
        except OperationalError:
            logger.warning("Esperando a PostgreSQL... (%d/30)", attempt + 1)
            time.sleep(2)
    else:
        raise RuntimeError("No se pudo conectar a PostgreSQL")

    with SessionLocal() as db:
        if not db.query(User).filter(User.username == settings.admin_username).first():
            db.add(User(username=settings.admin_username, password_hash=hash_password(settings.admin_password)))
            db.commit()
            logger.info("Usuario admin inicial '%s' creado", settings.admin_username)
