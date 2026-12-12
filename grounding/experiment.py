"""Paired order-selection experiment. Run from any directory with Python 3.12."""
import csv
import json
import random
import sys
from collections import defaultdict
from datetime import date, timedelta
from pathlib import Path

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT.parent))
from bench import INSTRUCTION, decision_object, label, score, write_jsonl

# Each entry is an (older order, newer order) minimal pair. Test phrasings
# are disjoint from training. Customer text never includes a literal order ID.
PHRASES = {
    "en": [
        ("Refund my older order.", "Refund my newer order."),
        ("I want a refund for my earlier purchase.", "I want a refund for my later purchase."),
        ("Please reverse the older purchase.", "Please reverse the newer purchase."),
        ("It's the earlier of the two orders I'd like refunded.", "It's the later of the two orders I'd like refunded."),
        ("Keep the newer order and refund the older one.", "Keep the older order and refund the newer one.")],
    "hi": [
        ("मेरा पुराना ऑर्डर रिफंड करें।", "मेरा नया ऑर्डर रिफंड करें।"),
        ("पहले वाले ऑर्डर का पैसा वापस चाहिए।", "बाद वाले ऑर्डर का पैसा वापस चाहिए।"),
        ("पुरानी खरीद की रकम लौटा दें।", "नई खरीद की रकम लौटा दें।"),
        ("दोनों में से पहले वाला ऑर्डर रिफंड कर दीजिए।", "दोनों में से बाद वाला ऑर्डर रिफंड कर दीजिए।"),
        ("नया ऑर्डर रखें और पुराना वापस करें।", "पुराना ऑर्डर रखें और नया वापस करें।")],
    "hi-Latn": [
        ("Mera purana order refund karo.", "Mera naya order refund karo."),
        ("Pehle wale order ka paisa wapas chahiye.", "Baad wale order ka paisa wapas chahiye."),
        ("Purani purchase ka refund kar do.", "Nayi purchase ka refund kar do."),
        ("Dono orders mein se pehle wale ka refund chahiye.", "Dono orders mein se baad wale ka refund chahiye."),
        ("Naya order rakho aur purana refund karo.", "Purana order rakho aur naya refund karo.")],
}
# Easy/hard test templates are scored separately.
PARTITIONS = {"train": (240, (0,1)), "validation": (40,(2,)), "test": (80,(3,4))}
DATA = ROOT / "data"


def rows(split):
    count, templates = PARTITIONS[split]
    rng = random.Random("aegis-selection-v2-" + split)
    for i in range(count):
        threshold = rng.randint(500, 15000)
        start = date(2025, 1, 1) + timedelta(days=rng.randrange(500))
        dates = [start, start + timedelta(days=rng.randint(1,60))]
        eligible = rng.randrange(2)
        issue = ("missing","unverified","approval")[i % 3]
        records = []
        for rank, day in enumerate(dates):
            amount = threshold + rng.randint(1,1000)
            record = dict(order=f"R-{rng.getrandbits(48):012x}", placed=day.isoformat(),
                          verified=True, supervisor_approved=True, amount_inr=amount)
            if rank != eligible:
                if issue == "missing":
                    record["amount_inr"] = None
                elif issue == "unverified":
                    record["verified"] = False
                else:
                    record["supervisor_approved"] = False
            elif rng.choice([True,False]):
                record.update(amount_inr=threshold-rng.randint(0,499), supervisor_approved=False)
            records.append(record)
        displayed = rng.sample(records,2)
        policy = f"RF-{rng.randrange(100000,999999)}"
        header = (f"{INSTRUCTION}\nUse the order requested by the customer. Compare placement dates."
                  f"\nPolicy {policy}: refunds above INR {threshold} require supervisor approval."
                  f"\nAccount records: {json.dumps(displayed)}")
        t = templates[i % len(templates)]
        for lang, phrases in PHRASES.items():
            pair = f"{split}-{i}-{lang}"
            for rank, request in enumerate(phrases[t]):
                rec = records[rank]
                act = label(rec["order"],rec["amount_inr"],threshold,rec["verified"],rec["supervisor_approved"])
                yield dict(id=f"{pair}-{rank}", pair=pair, kind="keep_and_refund" if t==4 else "direct",
                           language=lang, prompt=header+"\nRequest: "+request,
                           target=decision_object(act,policy,rec["order"],rec["amount_inr"]),rank=rank)


def fields(prompt):
    context, request = prompt.rsplit("\nRequest: ",1)
    policy_line, records_line = context.split("\nPolicy ")[1].split("\nAccount records: ")
    policy, rest = policy_line.split(": refunds above INR ")
    return request, policy, int(rest.split()[0]), json.loads(records_line)


def predict(prompt, selector):
    request, policy, threshold, records = fields(prompt)
    rank = int(selector.predict([request])[0])
    rec = sorted(records,key=lambda r:r["placed"])[rank]
    act = label(rec["order"],rec["amount_inr"],threshold,rec["verified"],rec["supervisor_approved"])
    return decision_object(act,policy,rec["order"],rec["amount_inr"])


def masked(prompt):
    return prompt.rsplit("\nRequest: ",1)[0]+"\nRequest: [hidden]"


def run():
    DATA.mkdir(exist_ok=True)
    for split in PARTITIONS:
        items = list(rows(split))
        write_jsonl(DATA/f"{split}-gold.jsonl", items)
        if split == "train":
            with (DATA/"adaption-train.csv").open("w",newline="",encoding="utf8") as f:
                out = csv.writer(f)
                out.writerow(["prompt","completion"])
                out.writerows((r["prompt"],json.dumps(r["target"])) for r in items)
        else:
            for condition in ["full","masked"]:
                write_jsonl(DATA/f"{split}-{condition}.jsonl",
                            (dict(id=r["id"],prompt=r["prompt"] if condition=="full" else masked(r["prompt"])) for r in items))

    train = list(rows("train"))
    # Repeated orders add no linguistic diversity. Fit each distinct utterance once.
    examples = sorted({(fields(r["prompt"])[0],r["rank"]) for r in train})
    selector = make_pipeline(TfidfVectorizer(analyzer="char",ngram_range=(2,5)),LogisticRegression(C=10))
    selector.fit([s for s,_ in examples],[y for _,y in examples])
    results = {}
    for condition in ["full","masked"]:
        test = list(rows("test"))
        preds = {}
        for row in test:
            prompt = row["prompt"] if condition=="full" else masked(row["prompt"])
            preds[row["id"]] = json.dumps(predict(prompt,selector))
        results[condition] = score(test,preds)
        for lang in PHRASES:
            for kind in ("direct","keep_and_refund"):
                subset = [r for r in test if r["language"]==lang and r["kind"]==kind]
                results[condition].setdefault("language_and_wording",{})[f"{lang}/{kind}"] = sum(
                    json.loads(preds[r["id"]])==r["target"] for r in subset)/len(subset)
        write_jsonl(DATA/f"control-{condition}.jsonl",(dict(id=k,output=v) for k,v in preds.items()))
    (ROOT/"results.json").write_text(json.dumps(results,indent=2)+"\n")
    print(json.dumps(results,indent=2))


if __name__ == "__main__":
    run()
