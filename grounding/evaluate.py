"""Score blind predictions against the matching grounding gold file."""
import argparse
import json
from pathlib import Path
from experiment import score


def read(path):
    return [json.loads(line) for line in path.read_text().splitlines()]


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("gold", type=Path)
    parser.add_argument("predictions", type=Path)
    args = parser.parse_args()
    gold = read(args.gold)
    predicted_rows = read(args.predictions)
    predictions = {r["id"]: r["output"] for r in predicted_rows}
    if len(predictions) != len(predicted_rows):
        parser.error("duplicate prediction ID")
    print(json.dumps(score(gold,predictions),indent=2))
