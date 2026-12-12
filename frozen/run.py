"""Resume a deterministic evaluation. Only blind input rows go to the model."""
import argparse
import hashlib
import json
from pathlib import Path
from urllib.request import Request, urlopen

def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()

def run(inputs, output, model):
    completed = {}
    if output.exists():
        for line in output.read_text().splitlines():
            r=json.loads(line)
            if r["model"] != model or r["id"] in completed:
                raise ValueError("Model mismatch or duplicate saved prediction")
            completed[r["id"]] = r["prompt_sha256"]
    with output.open("a") as f:
        for line in inputs.read_text().splitlines():
            r=json.loads(line)
            hashed = digest(r["prompt"])
            if r["id"] in completed:
                if completed[r["id"]]!=hashed:
                    raise ValueError("Input changed since previous run")
                continue
            body=dict(model=model,messages=[dict(role="user",content=r["prompt"])],
                      seed=17,temperature=0,max_tokens=192,chat_template_kwargs=dict(enable_thinking=False))
            req=Request("http://127.0.0.1:9197/v1/chat/completions",data=json.dumps(body).encode(),
                        headers={"Content-Type":"application/json"})
            with urlopen(req,timeout=180) as response:
                data=json.load(response)
            answer=data["choices"][0]
            result=dict(id=r["id"],prompt_sha256=hashed,model=model,output=answer["message"]["content"],
                        finish_reason=answer["finish_reason"],usage=data["usage"])
            print(json.dumps(result,ensure_ascii=False),file=f,flush=True)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("inputs",type=Path)
    p.add_argument("output",type=Path)
    p.add_argument("--model",default="aegis-base")
    a=p.parse_args()
    run(a.inputs,a.output,a.model)
