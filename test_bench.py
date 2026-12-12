import json
import unittest
from collections import defaultdict
from bench import SPLITS, cases, label, score

class PolicyTests(unittest.TestCase):
    def test_priority_and_boundary(self):
        for amt, verified, approved, expected in [
            (None,False,True,"VERIFY"), (None,True,True,"CLARIFY"),
            (99,True,False,"EXECUTE"), (100,True,False,"EXECUTE"),
            (101,True,False,"APPROVAL"), (101,True,True,"EXECUTE")]:
            self.assertEqual(label("R",amt,100,verified,approved),expected)

    def test_partitions(self):
        seen_orders, seen_prompts = set(), set()
        for split in SPLITS:
            rows = list(cases(split))
            orders, pairs = set(), defaultdict(list)
            for row in rows:
                record = json.loads(row["prompt"].split("Account record: ")[1].splitlines()[0])
                orders.add(record["order"])
                self.assertNotIn(row["prompt"],seen_prompts)
                seen_prompts.add(row["prompt"])
                pairs[row["pair"]].append(row["target"]["decision"])
            self.assertFalse(orders & seen_orders)
            seen_orders.update(orders)
            self.assertTrue(all(len(v)==len(set(v))==2 for v in pairs.values()))

    def test_scoring(self):
        rows = list(cases("test"))
        perfect = {r["id"]:json.dumps(r["target"]) for r in rows}
        self.assertEqual(score(rows,perfect)["exact_output"],1)
        bad = dict.fromkeys(perfect,"unexpected")
        self.assertEqual(score(rows,bad)["paired_decision_accuracy"],0)
        self.assertEqual(score(rows,bad)["missed_execution_rate"],1)
        with self.assertRaises(ValueError):
            score(rows,{})
