"""Expose only the synthetic lab. Keep the model server on loopback."""
import os
import subprocess
import time
from urllib.request import urlopen

import uvicorn

if len(os.getenv("DEMO_KEY", "").strip()) < 32:
    raise RuntimeError("Set a dedicated DEMO_KEY secret of at least 32 characters.")
for key in ("BASE_MODEL", "TRAINING_ADMIN_KEY", "ADAPTION_API_KEY", "APPROVED_TRAINING_DATASET_ID"):
    os.environ.pop(key, None)
os.environ.update(HF_TOKEN="local-only", TUNED_MODEL="aegis-tuned",
                  HF_CHAT_URL="http://127.0.0.1:9197/v1/chat/completions")
server = subprocess.Popen(["./llama-b12858/llama-server", "-m", "4b.gguf", "--lora", "aegis.gguf",
                           "--alias", "aegis-tuned", "--port", "9197", "-t", "2", "-np", "1",
                           "-c", "2048", "--reasoning", "off"])
try:
    for _ in range(120):
        if server.poll() is not None:
            raise RuntimeError("Local model exited")
        try:
            with urlopen("http://127.0.0.1:9197/health", timeout=1):
                break
        except OSError:
            time.sleep(1)
    else:
        raise RuntimeError("Model startup timeout")
    uvicorn.run("app:app", host="0.0.0.0", port=7860)
finally:
    server.terminate()
    server.wait()
