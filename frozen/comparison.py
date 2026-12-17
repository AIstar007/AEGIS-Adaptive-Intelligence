"""Generate the public recorded comparison from the frozen predictions."""
import hashlib
import json
from pathlib import Path
from frozen.metrics import grade, read

ROOT = Path(__file__).resolve().parent
DEST = ROOT.parent / "web" / "comparison.json"


def comparison():
    inputs = read(ROOT / "inputs.jsonl")
    gold = read(ROOT / "gold.jsonl")
    runs = {name: read(ROOT / f"{name}-predictions.jsonl") for name in ("base", "tuned")}
    scores = {name: grade(gold, rows)["counts"] for name, rows in runs.items()}
    cases = []
    for key, truth in gold.items():
        prompt = inputs[key]["prompt"]
        case = dict(truth, prompt=prompt)
        for name, rows in runs.items():
            row = rows[key]
            if row["prompt_sha256"] != hashlib.sha256(prompt.encode()).hexdigest():
                raise ValueError(f"Input mismatch for {key} in {name}")
            case[name] = json.loads(row["output"])
            case[name + "_match"] = case[name] == truth["target"]
        cases.append(case)
    return dict(scores=scores, cases=cases)


if __name__ == "__main__":
    DEST.write_text(json.dumps(comparison(), ensure_ascii=False, indent=2) + "\n", encoding="utf8")
