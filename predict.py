"""Collect exact raw responses from a local OpenAI-compatible model server."""
import argparse
import json
from urllib.request import Request, urlopen
from pathlib import Path

def collect(inputs, destination, model, endpoint):
    with inputs.open() as source, destination.open("x") as out:
        for line in source:
            example = json.loads(line)
            payload = dict(model=model, temperature=0, max_tokens=512,
                           messages=[dict(role="user", content=example["prompt"])])
            request = Request(endpoint, data=json.dumps(payload).encode(),
                              headers={"Content-Type":"application/json"})
            with urlopen(request, timeout=180) as response:
                message = json.load(response)["choices"][0]["message"]["content"]
            print(json.dumps(dict(id=example["id"], output=message)), file=out, flush=True)

if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("inputs", type=Path)
    p.add_argument("destination", type=Path)
    p.add_argument("model")
    p.add_argument("--endpoint", default="http://localhost:8000/v1/chat/completions")
    a = p.parse_args()
    collect(a.inputs, a.destination, a.model, a.endpoint)
