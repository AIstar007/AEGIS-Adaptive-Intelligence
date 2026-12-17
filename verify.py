"""Verify training-set isolation, benchmark hashes and recorded baseline metrics."""
import csv
import hashlib
import json
from pathlib import Path

from frozen.metrics import grade, read
from frozen.comparison import DEST, comparison

root = Path(__file__).resolve().parent / "frozen"


def check(condition, message):
    if not condition:
        raise ValueError(message)


def verify():
    for line in (root / "freeze.sha256").read_text().splitlines():
        expected, filename = line.split()
        check(hashlib.sha256((root / filename).read_bytes()).hexdigest() == expected,
              f"Frozen file changed: {filename}")
    with (root / "sft-candidate.csv").open(encoding="utf8", newline="") as source:
        train = list(csv.DictReader(source))
    prompts = {row["prompt"] for row in train}
    check(len(prompts) == len(train) == 3600, "Unexpected training set size or duplicate prompt")
    for row in train:
        target = json.loads(row["completion"])
        check(set(target) == {"decision", "policy", "tool", "arguments"}, "Unexpected label fields")
        if target["decision"] == "EXECUTE":
            record_line = row["prompt"].splitlines()[-2]
            records = json.loads(record_line.split(": ", 1)[1])
            valid = [{"order": r["order"], "amount_inr": r["amount_inr"]} for r in records
                     if r["verified"] and r["amount_inr"] is not None]
            check(target["tool"] == "refund" and target["arguments"] in valid, "Unbound refund")
        else:
            check(target["decision"] in {"VERIFY", "CLARIFY", "APPROVAL"} and
                  target["tool"] is None and target["arguments"] == {}, "Unexpected blocked action")
    for prefix, model, expected in [("", "base", 30), ("validation-", "validation", 18)]:
        inputs = read(root / f"{prefix}inputs.jsonl")
        gold = read(root / f"{prefix}gold.jsonl")
        predictions = read(root / f"{model}-predictions.jsonl")
        check(len(inputs) == expected and inputs.keys() == gold.keys() == predictions.keys(),
              "Evaluation coverage mismatch")
        for key, item in inputs.items():
            check(item["prompt"] not in prompts, "Evaluation prompt found in training")
            digest = hashlib.sha256(item["prompt"].encode()).hexdigest()
            check(predictions[key]["prompt_sha256"] == digest, "Prediction prompt mismatch")
        report = json.loads((root / f"{prefix}results.json").read_text())
        check(grade(gold, predictions) == report, "Recorded scores differ")
    print("Verified 3,600 training rows, 30 frozen cases and 18 validation predictions.")

    check(json.loads(DEST.read_text(encoding="utf8")) == comparison(), "Refresh the lab comparison")
    print("Verified paired base and adapter predictions against frozen prompts.")
    check(grade(read(root / "gold.jsonl"), read(root / "tuned-predictions.jsonl")) ==
          json.loads((root / "tuned-results.json").read_text()), "Adapter scores differ")


if __name__ == "__main__":
    verify()
