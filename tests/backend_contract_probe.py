from __future__ import annotations

import importlib.util
import json
import os
import socket
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any


BACKEND_COMMIT = "e6d6fc3070fdd2abe67f32fbba36bd77dffa71c0"


def load_feedback_test_fixtures(backend_root: Path):
    module_path = backend_root / "tests" / "test_feedback_api.py"
    spec = importlib.util.spec_from_file_location("rc01_backend_feedback_fixtures", module_path)
    if spec is None or spec.loader is None:
        raise RuntimeError(f"Unable to load backend fixtures from {module_path}")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def no_network(*_args: Any, **_kwargs: Any) -> None:
    raise RuntimeError("RC01 backend contract probes must not contact external services.")


def main() -> None:
    backend_root = Path(os.environ["PREBI_BACKEND_ROOT"]).resolve()
    static_root = os.environ.get("PREBI_STATIC_DIR")
    current_commit = subprocess.check_output(
        ["git", "-C", str(backend_root), "rev-parse", "HEAD"],
        text=True,
    ).strip()
    if current_commit != BACKEND_COMMIT:
        raise RuntimeError(f"Expected backend {BACKEND_COMMIT}, found {current_commit}.")

    sys.path.insert(0, str(backend_root / "src"))
    socket.socket.connect = no_network
    socket.create_connection = no_network
    os.environ["GOOGLE_API_KEY"] = "synthetic-provider-disabled"
    os.environ.pop("G1_ENABLE_TRACING", None)
    os.environ["LANGSMITH_TRACING"] = "false"
    os.environ["LANGCHAIN_TRACING"] = "false"
    os.environ["LANGCHAIN_TRACING_V2"] = "false"

    from fastapi.testclient import TestClient

    import prebi_g1.feedback_service as feedback_service_module
    import prebi_g1.main as backend_main
    from prebi_g1.analytics_models import LLMSegmentationOutput
    from prebi_g1.analytics_service import (
        ANALYTICS_PROMPT_VERSION,
        CODEBOOK_VERSION,
        DEFAULT_MODEL_NAME,
        create_original_analytics,
    )
    from prebi_g1.feedback_service import FeedbackService

    feedback_fixtures = load_feedback_test_fixtures(backend_root)

    class SyntheticAnalyticsService:
        def analyze(self, document_id: str, reflection_text: str):
            output = LLMSegmentationOutput.model_validate({
                "segments": [{
                    "text": reflection_text,
                    "process_labels": [{"label": "SW"}],
                    "scope": "in_scope",
                }],
            })
            return create_original_analytics(
                document_id,
                reflection_text,
                output,
                codebook_version=CODEBOOK_VERSION,
                prompt_version=ANALYTICS_PROMPT_VERSION,
                model_identifier=DEFAULT_MODEL_NAME,
            )

    model = feedback_fixtures.ScriptedModel(
        feedback_fixtures.DEFAULT_FEEDBACK_MODEL,
        fallback=feedback_fixtures.valid_output(),
    )
    with tempfile.TemporaryDirectory(prefix="prebi-rc01-rate-limit-") as directory:
        feedback_service_module.reserve_request_slot = lambda *_args, **_kwargs: None
        feedback_service = FeedbackService(
            model_factory=lambda *_args: model,
            rate_limit_path=Path(directory) / "rate-limit",
        )
        backend_main.get_backend_commit = lambda: BACKEND_COMMIT
        backend_main.get_analytics_service = lambda: SyntheticAnalyticsService()
        backend_main.get_feedback_service = lambda: feedback_service
        app = backend_main.create_app(static_dir=static_root)

        payload = json.load(sys.stdin)
        body = payload.get("body")
        if payload.get("fixture") == "valid_feedback_request":
            body = feedback_fixtures.valid_payload()
        with TestClient(app) as client:
            response = client.request(
                payload["method"],
                payload["path"],
                json=body,
            )

    result = {
        "status": response.status_code,
        "headers": {
            "content-type": response.headers.get("content-type"),
            "backend-commit": response.headers.get("X-PReBi-Backend-Commit"),
            "allow": response.headers.get("allow"),
        },
        "body": response.text,
    }
    print(json.dumps(result, separators=(",", ":")))


if __name__ == "__main__":
    main()
