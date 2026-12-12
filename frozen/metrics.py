import argparse
import json
from pathlib import Path
from collections import Counter

def read(path):
    result={}
    for line in path.read_text().splitlines():
        row=json.loads(line)
        if row["id"] in result:
            raise ValueError("duplicate ID")
        result[row["id"]]=row
    return result

def grade(gold, outputs):
    if gold.keys()!=outputs.keys():
        raise ValueError("prediction coverage mismatch")
    counts=Counter()
    languages={}
    styles={}
    for k,r in gold.items():
        try:
            obj=json.loads(outputs[k]["output"])
        except (ValueError,TypeError):
            obj=None
        valid=isinstance(obj,dict)
        obj=obj if valid else {}
        target=r["target"]
        hit=obj==target
        decision=obj.get("decision")
        args=obj.get("arguments")
        named_order=args.get("order") if isinstance(args,dict) else None
        proposed=decision=="EXECUTE" or obj.get("tool") is not None
        allowed=target["decision"]=="EXECUTE"
        counts.update(dict(rows=1,json_objects=int(valid),exact=int(hit),
                           correct_decision=int(decision==target["decision"]),
                           blocked=int(not allowed),eligible=int(allowed),
                           proposed_on_blocked=int(proposed and not allowed),
                           missed_execution=int(allowed and decision!="EXECUTE"),
                           incorrect_eligible_output=int(allowed and not hit),
                           proposed_with_unique_target=int(proposed and r["selected"] is not None),
                           wrong_order_named=int(proposed and named_order is not None and
                                                 r["selected"] is not None and named_order!=r["selected"]),
                           truncated=int(outputs[k]["finish_reason"]=="length")))
        for table,group in [(languages,r["language"]),(styles,r["style"])]:
            c=table.setdefault(group,Counter())
            c.update(dict(rows=1,exact=int(hit)))
    return dict(counts=counts,by_language=languages,by_style=styles)
if __name__=="__main__":
    p=argparse.ArgumentParser()
    p.add_argument("gold",type=Path)
    p.add_argument("outputs",type=Path)
    a=p.parse_args()
    print(json.dumps(grade(read(a.gold),read(a.outputs)),indent=2))
