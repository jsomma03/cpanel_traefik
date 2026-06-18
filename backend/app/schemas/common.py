from pydantic import BaseModel, ConfigDict, Field


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    username: str
    password: str


class InstanceIn(BaseModel):
    name: str = Field(min_length=1, max_length=64)
    traefik_api_url: str
    kv_type: str = Field(pattern="^(redis|consul)$")
    kv_address: str
    kv_password: str | None = None
    kv_prefix: str = "traefik"
    cert_resolvers: str | None = None
    api_auth_type: str | None = Field(None, pattern="^(basic|bearer)$")
    api_auth_credentials: str | None = None
    prometheus_url: str | None = None
    prometheus_label: str | None = None
    loki_url: str | None = None
    loki_label: str | None = None


class InstanceOut(InstanceIn):
    model_config = ConfigDict(from_attributes=True)

    id: int


class ConfigObjectIn(BaseModel):
    name: str = Field(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9_.@-]+$")
    config: dict
    enabled: bool = True


class ConfigObjectOut(ConfigObjectIn):
    model_config = ConfigDict(from_attributes=True)

    id: int
    kind: str
