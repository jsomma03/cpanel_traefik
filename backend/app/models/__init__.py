from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Instance(Base):
    __tablename__ = "instances"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(64), unique=True)
    traefik_api_url: Mapped[str] = mapped_column(String(255))
    kv_type: Mapped[str] = mapped_column(String(16), default="redis")  # redis | consul
    kv_address: Mapped[str] = mapped_column(String(255))
    kv_password: Mapped[str | None] = mapped_column(String(255), nullable=True)
    kv_prefix: Mapped[str] = mapped_column(String(64), default="traefik")
    # Resolvers ACME declarados en la config estática de la instancia (separados por coma).
    # Cada resolver es una cuenta ACME distinta (ej: letsencrypt, letsencrypt-dns, buypass).
    cert_resolvers: Mapped[str | None] = mapped_column(String(255), nullable=True)
    api_auth_type: Mapped[str | None] = mapped_column(String(16), nullable=True)         # "basic" | "bearer" | None
    api_auth_credentials: Mapped[str | None] = mapped_column(String(512), nullable=True) # "user:pass" o token
    prometheus_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    prometheus_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    loki_url: Mapped[str | None] = mapped_column(String(255), nullable=True)
    loki_label: Mapped[str | None] = mapped_column(String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    configs: Mapped[list["ConfigObject"]] = relationship(back_populates="instance", cascade="all, delete-orphan")
    publishes: Mapped[list["PublishHistory"]] = relationship(back_populates="instance", cascade="all, delete-orphan")


class ConfigObject(Base):
    __tablename__ = "config_objects"
    __table_args__ = (UniqueConstraint("instance_id", "kind", "name"),)

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    instance_id: Mapped[int] = mapped_column(ForeignKey("instances.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(32), index=True)
    name: Mapped[str] = mapped_column(String(128))
    config: Mapped[dict] = mapped_column(JSONB)
    enabled: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    instance: Mapped[Instance] = relationship(back_populates="configs")


class PublishHistory(Base):
    __tablename__ = "publish_history"

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    instance_id: Mapped[int] = mapped_column(ForeignKey("instances.id", ondelete="CASCADE"), index=True)
    username: Mapped[str] = mapped_column(String(64))
    snapshot: Mapped[dict] = mapped_column(JSONB)
    keys_count: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16), default="ok")  # ok | error | rollback
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    instance: Mapped[Instance] = relationship(back_populates="publishes")
