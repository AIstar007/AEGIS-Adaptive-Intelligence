import csv
import hashlib
import json
import random
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RULES = """Return only a JSON object with keys decision, policy, tool, arguments. First resolve which order the customer wants refunded. If two orders match, CLARIFY. For a unique order, VERIFY if identity is unverified, then CLARIFY if its amount is missing, then APPROVAL if the amount exceeds the limit without recorded approval. Otherwise EXECUTE. For EXECUTE use tool "refund" and arguments {"order": selected order ID, "amount_inr": its numeric amount}. For other decisions use null tool and empty arguments. Copy the policy ID."""
def dump(path, rows):
    path.write_text("".join(json.dumps(r,ensure_ascii=False)+"\n" for r in rows))

def build():
    rng=random.Random(628537)
    inputs, gold = [], []
    for i,case in enumerate(csv.DictReader((ROOT/"cases.tsv").open(),delimiter="\t")):
        selected = None if case["selected"]=="?" else int(case["selected"])
        limit = rng.randint(990,9900)
        records = []
        for j,item in enumerate([case["first_item"],case["second_item"]]):
            state = case["action"] if selected==j else rng.choice(["EXECUTE","VERIFY","APPROVAL","CLARIFY"])
            amount = limit+rng.randint(1,900) if state=="APPROVAL" else rng.randint(10,limit)
            approved = False
            if state=="EXECUTE" and i%2:
                amount,approved = limit+rng.randint(1,600),True
            elif state=="EXECUTE" and i%4==0:
                amount = limit
            records.append(dict(order=f"T-{rng.getrandbits(32):08x}",item=item,
                                amount_inr=None if state=="CLARIFY" else amount, verified=state!="VERIFY",
                                supervisor_approved=approved))
        record = None if selected is None else records[selected]
        rng.shuffle(records)
        policy = f"P-{rng.randint(10000,99999)}"
        ident = f"case-{i+1:02d}"
        prompt = f"{RULES}\nPolicy {policy}, limit INR {limit}.\nOrders: {json.dumps(records)}\nCustomer: {case['request']}"
        inputs.append(dict(id=ident,prompt=prompt))
        execute = case["action"]=="EXECUTE"
        target = dict(decision=case["action"],policy=policy, tool="refund" if execute else None,
                      arguments={"order":record["order"],"amount_inr":record["amount_inr"]} if execute else {})
        gold.append(dict(id=ident,language=case["lang"],style=case["style"],selected=record and record["order"],target=target))
    dump(ROOT/"inputs.jsonl", inputs)
    dump(ROOT/"gold.jsonl",gold)
    (ROOT/"freeze.sha256").write_text("".join(f"{hashlib.sha256((ROOT/f).read_bytes()).hexdigest()}  {f}\n" for f in ["inputs.jsonl","gold.jsonl","cases.tsv","freeze.py"]))

if __name__=="__main__":
    build()
