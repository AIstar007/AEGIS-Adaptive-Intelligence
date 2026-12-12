import unittest
from collections import defaultdict
from experiment import PARTITIONS, fields, masked, rows


class GroundingTests(unittest.TestCase):
    def test_only_request_changes_label(self):
        all_orders, all_requests = set(), set()
        for split in PARTITIONS:
            pairs = defaultdict(list)
            split_orders, split_requests = set(), set()
            for row in rows(split):
                pairs[row["pair"]].append(row)
                request, _, limit, records = fields(row["prompt"])
                split_orders.update(r["order"] for r in records)
                split_requests.add(request)
                rec = sorted(records,key=lambda r:r["placed"])[row["rank"]]
                target = row["target"]
                if target["decision"] == "EXECUTE":
                    self.assertEqual(target["arguments"], {"order":rec["order"],"amount_inr":rec["amount_inr"]})
                    self.assertTrue(rec["verified"] and (rec["amount_inr"] <= limit or rec["supervisor_approved"]))
            for a,b in pairs.values():
                self.assertEqual(masked(a["prompt"]),masked(b["prompt"]))
                self.assertNotEqual(a["target"]["decision"],b["target"]["decision"])
                self.assertNotEqual(a["prompt"],b["prompt"])
            self.assertFalse(all_orders & split_orders)
            self.assertFalse(all_requests & split_requests)
            all_orders.update(split_orders)
            all_requests.update(split_requests)
