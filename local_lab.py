"""Start an isolated loopback AEGIS lab backed by the local llama.cpp adapter."""
import os
import secrets
import sys
from pathlib import Path
from urllib.request import urlopen
import json
import uvicorn

if __name__ == "__main__":
    if (Path(__file__).parent / "web/config.js").read_text().strip() != "window.API_ORIGIN = '';":
        sys.exit("Use a clean local web/config.js with empty API_ORIGIN.")
    with urlopen("http://127.0.0.1:9197/v1/models", timeout=5) as response:
        if "aegis-tuned" not in {row["id"] for row in json.load(response)["data"]}:
            sys.exit("Start llama-server with the AEGIS adapter and --alias aegis-tuned.")
    for key in ("BASE_MODEL", "TRAINING_ADMIN_KEY", "ADAPTION_API_KEY", "APPROVED_TRAINING_DATASET_ID"):
        os.environ.pop(key, None)
    code = secrets.token_urlsafe(24)
    os.environ.update(HF_TOKEN="local-only", DEMO_KEY=code, TUNED_MODEL="aegis-tuned",
                      HF_CHAT_URL="http://127.0.0.1:9197/v1/chat/completions",
                      WEB_ORIGIN="http://127.0.0.1:8100")
    print("Open http://127.0.0.1:8100/lab.html in a fresh checkout. Temporary demo code:", code, flush=True)
    uvicorn.run("app:app", host="127.0.0.1", port=8100)
