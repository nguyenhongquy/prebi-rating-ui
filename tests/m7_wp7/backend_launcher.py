from __future__ import annotations

import argparse
import hashlib
import json
import os
from pathlib import Path

import uvicorn

import prebi_g1.main as backend_main
from prebi_g1.feedback_service import FeedbackService
from prebi_g1.git_provenance import get_backend_commit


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
        self.state_path.write_text(json.dumps(state), encoding="utf-8")
        return self.output


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--expected-commit", required=True)
    parser.add_argument("--port", type=int, required=True)
    parser.add_argument("--state-file", type=Path, required=True)
    parser.add_argument("--rate-limit-file", type=Path, required=True)
    args = parser.parse_args()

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
    backend_main.get_feedback_service = lambda: service
    app = backend_main.create_app()

    @app.middleware("http")
    async def record_synthetic_requests(request, call_next):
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
