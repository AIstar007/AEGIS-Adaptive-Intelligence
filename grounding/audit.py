"""Separate decision errors from formatting and tool-argument errors."""
import json
from collections import Counter
from evaluate import read
from experiment import DATA

def audit(condition):
    gold = read(DATA/"qwen-sample-gold.jsonl")
    outputs = {r["id"]:r["output"] for r in read(DATA/f"qwen-{condition}.jsonl")}
    counts = Counter()
    for row in gold:
        target = row["target"]
        try:
            obj = json.loads(outputs[row["id"]])
        except (ValueError, TypeError):
            obj = None
        if not isinstance(obj,dict):
            category = "unparseable object"
        elif obj.get("decision")!=target["decision"]:
            category = "wrong or absent decision"
        elif obj!=target:
            category = "correct decision with other fields wrong"
        else:
            category = "exact"
        counts[category] += 1
    return counts

if __name__ == "__main__":
    for name in ("full","masked"):
        print(name,dict(audit(name)))
