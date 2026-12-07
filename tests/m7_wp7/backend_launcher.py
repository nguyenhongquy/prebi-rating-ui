from __future__ import annotations

import argparse
import errno
import hashlib
import json
import os
from pathlib import Path
import socket

import uvicorn
from fastapi import HTTPException
from fastapi.responses import JSONResponse

import prebi_g1.main as backend_main
from prebi_g1.analytics_service import AnalyticsService
from prebi_g1.feedback_service import FeedbackService
from prebi_g1.git_provenance import get_backend_commit


def assert_egress_denied() -> None:
    for family, address in (
        (socket.AF_INET, ("192.0.2.1", 443)),
        (socket.AF_INET6, ("2001:db8::1", 443)),
    ):
        for kind in (socket.SOCK_STREAM, socket.SOCK_DGRAM):
            with socket.socket(family, kind) as connection:
                connection.settimeout(1)
                try:
                    connection.connect(address)
                except OSError as exc:
                    if exc.errno not in (errno.EPERM, errno.EACCES):
                        raise RuntimeError("Backend egress isolation not proven.") from exc
                else:
                    raise RuntimeError("Backend egress isolation is not enforced.")


class ScriptedModel:
    def __init__(self, model_name: str, output: dict, state_path: Path) -> None:
        self.model = model_name
        self.output = output
        self.state_path = state_path

    def with_structured_output(self, _schema):
        return self

    def invoke(self, prompt: str, config=None):
        state = json.loads(self.state_path.read_text(encoding="utf-8"))
        state["model_invocations"] += 1
        state["model_prompt_sha256"].append(
            hashlib.sha256(prompt.encode("utf-8")).hexdigest()
        )
        failure = state.get("scripted_failures", {}).get(str(state["model_invocations"]))
        self.state_path.write_text(json.dumps(state), encoding="utf-8")
        if failure == "temporary":
            raise ConnectionError("Synthetic temporary provider failure.")
        if failure == "invalid":
            return {}
        if failure is not None:
            raise RuntimeError("Unknown synthetic failure script.")
        return self.output


class ScriptedAnalyticsModel:
    def __init__(self, state_path: Path) -> None:
        self.state_path = state_path

    def with_structured_output(self, _schema):
        return self

    def invoke(self, prompt: str, config=None):
        text = prompt.split("<REFLECTION INPUT>\n", 1)[1].split(
            "\n</REFLECTION INPUT>", 1
        )[0]
        if not text.startswith("SYNTHETIC WP7 "):
            raise ValueError("Only explicitly synthetic reflections are permitted.")
        state = json.loads(self.state_path.read_text(encoding="utf-8"))
        state["analytics_model_invocations"] = state.get("analytics_model_invocations", 0) + 1
        self.state_path.write_text(json.dumps(state), encoding="utf-8")
        return {"segments": [{"text": text, "scope": "in_scope", "process_labels": [{"label": "SW"}]}]}


def disable_historical_g1():
    raise HTTPException(status_code=503, detail="Historical G1 is disabled in this synthetic harness.")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--expected-commit", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--state-file", type=Path, required=True)
    parser.add_argument("--rate-limit-file", type=Path, required=True)
    args = parser.parse_args()

    assert_egress_denied()
    for name in (
        "GOOGLE_API_KEY",
        "GEMINI_API_KEY",
        "LANGSMITH_API_KEY",
        "LANGCHAIN_API_KEY",
    ):
        os.environ.pop(name, None)
    os.environ["GOOGLE_API_KEY"] = "SYNTHETIC-NO-PROVIDER"
    os.environ["LANGSMITH_TRACING"] = "false"
    os.environ["LANGCHAIN_TRACING_V2"] = "false"
    os.environ["LANGCHAIN_TRACING"] = "false"
    os.environ["G1_ENABLE_TRACING"] = "false"

    actual_commit = get_backend_commit()
    if actual_commit != args.expected_commit:
        raise SystemExit("Backend provenance does not match the approved clean baseline.")

    fixture_path = (
        Path(backend_main.__file__).resolve().parents[1]
        / "reflection_assessment_feedback"
        / "resources"
        / "fixtures"
        / "feedback-generation"
        / "1.1.0"
        / "g11-artifact.json"
    )
    fixture = json.loads(fixture_path.read_text(encoding="utf-8"))
    service = FeedbackService(
        model_factory=lambda _key, model_name, _timeout: ScriptedModel(
            model_name, fixture["output"], args.state_file
        ),
        rate_limit_path=args.rate_limit_file,
    )
    analytics_service = AnalyticsService(
        model_factory=lambda _key: ScriptedAnalyticsModel(args.state_file),
        rate_limit_path=args.rate_limit_file,
    )
    backend_main.get_feedback_service = lambda: service
    backend_main.get_analytics_service = lambda: analytics_service
    app = backend_main.create_app()
    app.dependency_overrides[backend_main.get_g1_service] = disable_historical_g1

    @app.middleware("http")
    async def record_synthetic_requests(request, call_next):
        if request.url.path not in {
            "/health",
            "/openapi.json",
            "/api/g1/generate",
            "/api/g1.1/analytics",
            "/api/g1.1/feedback",
            "/api/v2/feedback",
        }:
            return JSONResponse(status_code=404, content={"detail": "Not found"})
        if request.method == "POST" and request.url.path in {
            "/api/g1.1/analytics", "/api/g1.1/feedback", "/api/v2/feedback"
        }:
            try:
                data = await request.json()
            except (json.JSONDecodeError, UnicodeDecodeError):
                data = None
            if isinstance(data, dict):
                analytics = data.get("confirmed_analytics")
                text = (
                    data.get("reflection_text")
                    if request.url.path == "/api/g1.1/analytics"
                    else analytics.get("document_text") if isinstance(analytics, dict) else None
                )
                if isinstance(text, str) and not (
                    text.startswith("SYNTHETIC WP7 ") or text == "  Ä😀é\n 第二行"
                ):
                    return JSONResponse(status_code=403, content={"detail": "Synthetic input required"})
        response = await call_next(request)
        state = json.loads(args.state_file.read_text(encoding="utf-8"))
        state["http_requests"].append(
            {"path": request.url.path, "status": response.status_code}
        )
        args.state_file.write_text(json.dumps(state), encoding="utf-8")
        return response

    uvicorn.run(app, host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
