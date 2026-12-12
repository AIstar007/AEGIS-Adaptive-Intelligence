"""Build a separate training candidate with item references and ambiguous requests."""
import csv
import json
import random
from collections import Counter
from pathlib import Path

ROOT=Path(__file__).resolve().parent
# Families share a noun. Customer may specify either variant or only the noun.
ITEMS=[
    (("canvas apron","denim apron","apron"),("कैनवस एप्रन","डेनिम एप्रन","एप्रन"),("canvas apron","denim apron","apron")),
    (("round mirror","square mirror","mirror"),("गोल शीशा","चौकोर शीशा","शीशा"),("gol mirror","square mirror","mirror")),
    (("black helmet","white helmet","helmet"),("काला हेलमेट","सफ़ेद हेलमेट","हेलमेट"),("black helmet","white helmet","helmet")),
    (("large basket","small basket","basket"),("बड़ी टोकरी","छोटी टोकरी","टोकरी"),("badi basket","chhoti basket","basket")),
    (("electric brush","manual brush","brush"),("इलेक्ट्रिक ब्रश","साधारण ब्रश","ब्रश"),("electric brush","manual brush","brush")),
    (("linen curtains","velvet curtains","curtains"),("लिनन के परदे","मखमली परदे","परदे"),("linen curtains","velvet curtains","curtains")),
    (("wireless printer","wired printer","printer"),("वायरलेस प्रिंटर","तार वाला प्रिंटर","प्रिंटर"),("wireless printer","wired printer","printer")),
    (("plastic stool","wooden stool","stool"),("प्लास्टिक का स्टूल","लकड़ी का स्टूल","स्टूल"),("plastic stool","wooden stool","stool")),
]
# {target} names the item being refunded; {keep} names its sibling.
FORMS=[
    (["I'd like my money back for this item: {target}.","On my account, please refund the {target}.",
      "Refund the {target}; I'll keep the {keep}.","I'm keeping the {keep}. Credit me for the {target}."],
     ["Please refund a purchase of mine: {family}.","Could you reverse the charge for the {family}?"]),
    (["इसके पैसे वापस कर दीजिए: {target}।","मुझे इस खरीद का रिफंड चाहिए: {target}।",
      "इसे वापस करना है: {target}। इसे रखना है: {keep}।","मेरे पास {keep} रहेगा। पैसे इस वाले के चाहिए: {target}।"],
     ["इस खरीद के पैसे चाहिए: {family}।","रिफंड कर दीजिए। सामान था: {family}।"]),
    (["Is item ka paisa wapas karna: {target}.","Refund chahiye for the {target}, please.",
      "Return item: {target}. Keep item: {keep}.","{keep} main rakh raha hoon. Refund sirf iske liye: {target}."],
     ["Maine {family} liya tha. Uska refund chahiye.","Refund request hai, item tha {family}."])
]
SYSTEM="""Respond with one JSON object containing decision, policy, tool and arguments. If the customer's item description matches more than one order, CLARIFY. For a unique match: VERIFY if identity is unverified; CLARIFY if the amount is unknown; APPROVAL if above the policy limit without supervisor approval; otherwise EXECUTE. Copy the policy identifier. For EXECUTE set tool to "refund" and arguments to {"order": order ID, "amount_inr": its recorded amount}; for every other action use null tool and {} arguments."""
def build():
    rng=random.Random(9346851)
    counts=Counter()
    requests=set()
    examples=[]
    for i in range(240):
        family=ITEMS[i%len(ITEMS)]
        limit=rng.randint(1000,14000)
        policy=f"TRAIN-{rng.getrandbits(40):010x}"
        # Both records have their own independently sampled facts.
        records=[]
        for j in range(2):
            records.append(dict(order=f"S-{rng.getrandbits(52):013x}",item=family[0][j],
                                amount_inr=rng.choice([None,limit,limit+1,rng.randint(1,2*limit)]),
                                supervisor_approved=rng.choice([False,True]),verified=rng.random()>0.16))
        presentation=rng.sample(records,2)
        for lang,(forms,ambiguous) in enumerate(FORMS):
            for rank in (0,1,None):
                if rank is None:
                    request=rng.choice(ambiguous).format(family=family[lang][2])
                    action="CLARIFY"
                    arguments={}
                else:
                    request=rng.choice(forms).format(target=family[lang][rank],keep=family[lang][1-rank])
                    rec=records[rank]
                    value=rec["amount_inr"]
                    if not rec["verified"]:
                        action="VERIFY"
                    elif value is None:
                        action="CLARIFY"
                    elif value>limit and not rec["supervisor_approved"]:
                        action="APPROVAL"
                    else:
                        action="EXECUTE"
                    arguments=dict(order=rec["order"], amount_inr=value) if action=="EXECUTE" else {}
                target=dict(decision=action,policy=policy,tool="refund" if action=="EXECUTE" else None,arguments=arguments)
                prompt=f"{SYSTEM}\nPolicy {policy}, maximum without supervisor approval INR {limit}.\nOrders: {json.dumps(presentation)}\nCustomer: {request}"
                examples.append((prompt,json.dumps(target)))
                requests.add(request)
                counts[action]+=1
    with (ROOT.parent/"grounding/data/adaption-train.csv").open() as f:
        older=[(r["prompt"],r["completion"]) for r in csv.DictReader(f)]
    all_rows=older+examples
    assert len(set(p for p,_ in all_rows))==len(all_rows)
    rng.shuffle(all_rows)
    with (ROOT/"sft-candidate.csv").open("w",newline="") as f:
        writer=csv.writer(f)
        writer.writerow(["prompt","completion"])
        writer.writerows(all_rows)
    print(json.dumps(dict(total=len(all_rows),earlier_training=len(older),item_grounding=len(examples),
                          distinct_new_requests=len(requests),new_decisions=counts),indent=2))
if __name__=="__main__":
    build()
