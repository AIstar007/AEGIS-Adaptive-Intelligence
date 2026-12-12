"""Frozen 6-scenario pilot, covering each policy issue with both request styles."""
import json
from pathlib import Path
from urllib.request import Request, urlopen
from experiment import DATA, ROOT, masked, rows, score, write_jsonl

URL = "http://127.0.0.1:9197/v1/chat/completions"
def main():
    gold = list(rows("test"))[:36]
    write_jsonl(DATA/"qwen-sample-gold.jsonl", gold)
    report = {}
    cache = {}
    for condition in ("full","masked"):
        predictions = {}
        for row in gold:
            prompt = row["prompt"] if condition=="full" else masked(row["prompt"])
            if prompt not in cache:
                payload = dict(model="qwen-pilot",messages=[dict(role="user",content=prompt)],
                               temperature=0, seed=17, max_tokens=160,
                               chat_template_kwargs=dict(enable_thinking=False))
                req = Request(URL, data=json.dumps(payload).encode(),headers={"Content-Type":"application/json"})
                with urlopen(req,timeout=180) as res:
                    cache[prompt] = json.load(res)["choices"][0]["message"]["content"]
            predictions[row["id"]] = cache[prompt]
        write_jsonl(DATA/f"qwen-{condition}.jsonl",(dict(id=k,output=v) for k,v in predictions.items()))
        report[condition] = score(gold,predictions)
        print(condition,report[condition],flush=True)
    (ROOT/"qwen-results.json").write_text(json.dumps(report,indent=2)+"\n")

if __name__ == "__main__":
    main()
