"""Consultas PromQL predefinidas contra el Prometheus asociado a una instancia."""

import time

import httpx

# {label} se reemplaza por un filtro opcional instance_name="..."
QUERIES = {
    "rps_by_entrypoint": 'sum(rate(traefik_entrypoint_requests_total{{{label}}}[5m])) by (entrypoint)',
    "rps_by_code": 'sum(rate(traefik_entrypoint_requests_total{{{label}}}[5m])) by (code)',
    "rps_by_service": 'sum(rate(traefik_service_requests_total{{{label}}}[5m])) by (service)',
    "latency_p50": 'histogram_quantile(0.50, sum(rate(traefik_entrypoint_request_duration_seconds_bucket{{{label}}}[5m])) by (le))',
    "latency_p95": 'histogram_quantile(0.95, sum(rate(traefik_entrypoint_request_duration_seconds_bucket{{{label}}}[5m])) by (le))',
    "latency_p99": 'histogram_quantile(0.99, sum(rate(traefik_entrypoint_request_duration_seconds_bucket{{{label}}}[5m])) by (le))',
    "open_connections": 'sum(traefik_open_connections{{{label}}}) by (entrypoint)',
    # Recursos del proceso Traefik (expuestos por el endpoint prometheus de Go)
    "rps_total": 'sum(rate(traefik_entrypoint_requests_total{{{label}}}[5m]))',
    "cpu_percent": 'sum(rate(process_cpu_seconds_total{{{label}}}[2m])) * 100',
    "memory_bytes": 'sum(process_resident_memory_bytes{{{label}}})',
    "memory_mb": 'sum(process_resident_memory_bytes{{{label}}}) / 1024 / 1024',
    "goroutines": 'sum(go_goroutines{{{label}}})',
    "open_fds": 'sum(process_open_fds{{{label}}})',
    "uptime_seconds": 'time() - max(process_start_time_seconds{{{label}}})',
}


def query_range(prometheus_url: str, query_name: str, minutes: int, label_value: str | None) -> dict:
    if query_name not in QUERIES:
        raise ValueError(f"Query desconocida: {query_name}")
    label = f'instance_name="{label_value}"' if label_value else ""
    promql = QUERIES[query_name].format(label=label)

    end = time.time()
    start = end - minutes * 60
    step = max(15, (minutes * 60) // 200)

    with httpx.Client(base_url=prometheus_url.rstrip("/"), timeout=10) as client:
        r = client.get(
            "/api/v1/query_range",
            params={"query": promql, "start": start, "end": end, "step": step},
        )
        r.raise_for_status()
        return r.json()
