"""AEGIS simulation and evaluation API. No payment tools are connected."""
import json
import os
import secrets
from pathlib import Path

import httpx
from fastapi import FastAPI, Header, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, ConfigDict, Field
from typing import Literal

from bench import label, decision_object
from guard import fixture_context, review
from frozen.metrics import read, grade
from training_api import router as training_router

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "frozen"
app = FastAPI(title="AEGIS")
app.include_router(training_router)
app.add_middleware(CORSMiddleware, allow_origins=[os.getenv("WEB_ORIGIN", "")],
                   allow_methods=["GET", "POST"], allow_headers=["Content-Type", "X-Demo-Key"])
inputs = read(DATA / "inputs.jsonl")
gold = read(DATA / "gold.jsonl")
baseline = read(DATA / "base-predictions.jsonl")
models = {"baseline": os.getenv("BASE_MODEL"), "tuned": os.getenv("TUNED_MODEL")}
demo_key = os.getenv("DEMO_KEY")
token = os.getenv("HF_TOKEN")
endpoint = os.getenv("HF_CHAT_URL", "https://router.huggingface.co/v1/chat/completions")


class Scenario(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    message: str = Field(min_length=1, max_length=600, pattern=r"\S")
    amount: int | None = Field(ge=1, le=1000000)
    limit: int = Field(ge=0, le=1000000)
    verified: bool
    approved: bool


class Inference(BaseModel):
    case_id: str | None = None
    scenario: Scenario | None = None
    model: Literal["baseline", "tuned"]


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/benchmark")
def benchmark():
    return {"metrics": grade(gold, baseline),
            "models": [k for k, v in models.items() if v and token and demo_key],
            "cases": [dict(**g, prompt=inputs[k]["prompt"], output=json.loads(baseline[k]["output"]))
                      for k, g in gold.items()]}


@app.post("/api/simulate")
def simulate(scenario: Scenario):
    action = label("ORD-2048", scenario.amount, scenario.limit, scenario.verified, scenario.approved)
    return decision_object(action, "RF-004", "ORD-2048", scenario.amount)


def scenario_record(scenario):
    return dict(order="ORD-2048", amount_inr=scenario.amount, verified=scenario.verified,
                  supervisor_approved=scenario.approved)


def live_prompt(scenario):
    record = scenario_record(scenario)
    return (inputs["case-01"]["prompt"].split("\nPolicy ")[0] +
            f"\nPolicy RF-004, limit INR {scenario.limit}.\nOrders: {json.dumps([record])}"
            f"\nCustomer: {scenario.message}")


@app.post("/api/infer")
async def infer(req: Inference, response: Response, x_demo_key: str = Header(default="")):
    response.headers["Cache-Control"] = "no-store"
    if not (models[req.model] and demo_key and token):
        raise HTTPException(503, "Model unavailable")
    if not secrets.compare_digest(x_demo_key.encode(), demo_key.encode()):
        raise HTTPException(403, "Check your demo access code.")
    if req.case_id in inputs and req.scenario is None:
        prompt = inputs[req.case_id]["prompt"]
        context = fixture_context(prompt, gold[req.case_id]["selected"])
    elif req.scenario and req.case_id is None:
        prompt = live_prompt(req.scenario)
        context = "RF-004", req.scenario.limit, scenario_record(req.scenario)
    else:
        raise HTTPException(422, "Choose one scenario or benchmark case.")
    body = dict(model=models[req.model], messages=[dict(role="user", content=prompt)],
                temperature=0, max_tokens=192, chat_template_kwargs={"enable_thinking": False})
    try:
        async with httpx.AsyncClient(timeout=60) as client:
            provider = await client.post(endpoint, json=body, headers={"Authorization": f"Bearer {token}"})
            provider.raise_for_status()
            raw = provider.json()["choices"][0]["message"]["content"]
            result = json.loads(raw)
            if not isinstance(result, dict):
                raise ValueError()
            return review(result, *context)
    except (ValueError, KeyError, IndexError, TypeError, httpx.HTTPError):
        raise HTTPException(502, "Inference failed or returned invalid JSON. Check model availability.")


app.mount("/", StaticFiles(directory=ROOT / "web", html=True), name="web")
