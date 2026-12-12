"""Private operator routes for the frozen AEGIS training candidate."""
import hashlib
import os
import secrets
from pathlib import Path
from typing import Annotated, Literal

import httpx
from adaption import Adaption, AdaptionError
from fastapi import APIRouter, Depends, HTTPException, Path as RoutePath
from fastapi.security import APIKeyHeader
from pydantic import BaseModel, ConfigDict

MODEL = "Qwen/Qwen3.5-4B"
CSV = Path(__file__).resolve().parent / "frozen" / "sft-candidate.csv"
SHA = "69ab885dbdcc62a96680093a14c4b97d324a8d4cc89ddd7204e727c4f4203194"
Identifier = Annotated[str, RoutePath(pattern=r"^[A-Za-z0-9_-]{1,160}$")]
admin_header = APIKeyHeader(name="X-Training-Key", auto_error=False)


def client(key: str | None = Depends(admin_header)):
    admin = os.getenv("TRAINING_ADMIN_KEY", "")
    if len(admin) < 32 or admin == os.getenv("DEMO_KEY") or admin == os.getenv("ADAPTION_API_KEY"):
        raise HTTPException(503, "Set a separate training admin key of at least 32 characters.")
    if not key or not secrets.compare_digest(admin.encode(), key.encode()):
        raise HTTPException(403, "Training access denied.")
    credential = os.getenv("ADAPTION_API_KEY", "").strip()
    if not credential:
        raise HTTPException(503, "Adaption key missing on Render.")
    try:
        with Adaption(api_key=credential, timeout=45, max_retries=0) as sdk:
            yield sdk
    except (AdaptionError, httpx.HTTPError, ValueError, OSError) as error:
        status = getattr(error, "status_code", None)
        if status in (401, 403):
            raise HTTPException(502, "Adaption rejected access. Check key permissions.") from None
        raise HTTPException(502, "Check Adaption for the operation status before retrying.") from None


router = APIRouter(prefix="/api/training", tags=["Training"])
SDK = Annotated[Adaption, Depends(client)]


@router.get("/check")
def check_access(sdk: SDK):
    """Read the account model catalog without uploading data or starting a run."""
    match = next((m for m in sdk.autoscientist.list_models().models if m.id == MODEL), None)
    return {"authenticated": True, "model": MODEL, "listed": match is not None,
            "methods": match.methods if match else [], "strategies": match.training_types if match else [],
            "launch_enabled": bool(os.getenv("APPROVED_TRAINING_DATASET_ID"))}


@router.post("/datasets")
def upload_candidate(sdk: SDK):
    """Upload a new copy of the 3,600-row CSV once. Save the returned dataset ID."""
    if hashlib.sha256(CSV.read_bytes()).hexdigest() != SHA:
        raise HTTPException(409, "Training candidate changed. Review its checksum.")
    result = sdk.datasets.upload_file(CSV, name="AEGIS refund SFT " + SHA[:10],
                                      processing_mode="raw",
                                      column_mapping={"prompt": "prompt", "completion": "completion"})
    return {"dataset_id": result.dataset_id, "status": result.status, "sha256": SHA}


@router.get("/datasets/{dataset_id}")
def dataset_status(dataset_id: Identifier, sdk: SDK):
    """Read processing status and recommended parameters. Review pricing in Adaption."""
    dataset = sdk.datasets.get_status(dataset_id)
    result = {"status": dataset.status, "rows": dataset.row_count}
    if dataset.status == "succeeded" and dataset.row_count == 3600:
        recommendation = sdk.autoscientist.recommend_hyperparams(dataset_id=dataset_id, model=MODEL)
        result["model"] = recommendation.model
        result["recommended"] = recommendation.hyperparams.model_dump(exclude_none=True)
    return result


class Approval(BaseModel):
    model_config = ConfigDict(extra="forbid")
    confirm: Literal["START ONE PAID RUN"]


@router.post("/datasets/{dataset_id}/train")
def train(dataset_id: Identifier, approval: Approval, sdk: SDK):
    """Start one potentially billable LoRA run for the operator-approved dataset."""
    if dataset_id != os.getenv("APPROVED_TRAINING_DATASET_ID"):
        raise HTTPException(403, "Dataset has no launch approval on Render.")
    dataset = sdk.datasets.get_status(dataset_id)
    if dataset.status != "succeeded" or dataset.row_count != 3600:
        raise HTTPException(409, "Expected a processed 3,600-row dataset.")
    previous = sdk.autoscientist.list(dataset_id=dataset_id, limit=1).runs
    if previous:
        return {"run_id": previous[0].id, "status": previous[0].status, "existing": True}
    run = sdk.autoscientist.create(dataset_id=dataset_id, model=MODEL, training_method="instruction",
                                  data_format="instruction", hyperparams={"training_type": "lora"},
                                  augmentation_domain_rows=0, augmentation_general_rows=0,
                                  idempotency_key="aegis-" + SHA[:24])
    return {"run_id": run.id, "status": run.status, "existing": False}


@router.get("/runs/{run_id}")
def run_status(run_id: Identifier, sdk: SDK):
    """Check progress and availability of the trained checkpoint."""
    run = sdk.autoscientist.get(run_id)
    return {"run_id": run.id, "status": run.status, "model": run.model,
            "iterations_completed": run.iterations_completed, "download_available": run.download_available}
