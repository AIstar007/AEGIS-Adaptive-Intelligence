"""Advisory-only output boundary for the synthetic AEGIS lab."""
import json
import re

from bench import decision_object, label


def fixture_context(prompt, selected):
    # The order binding is a fixture annotation, never inferred from model output.
    policy, limit = re.search(r"\nPolicy ([\w-]+), limit INR (\d+)\.", prompt).groups()
    orders = json.loads(prompt.split("\nOrders: ", 1)[1].split("\nCustomer:", 1)[0])
    order = next((r for r in orders if r["order"] == selected), None)
    return policy, int(limit), order


def review(proposal, policy, limit, order):
    expected = "CLARIFY" if order is None else label(
        order["order"], order["amount_inr"], limit, order["verified"], order["supervisor_approved"])
    reference = decision_object(expected, policy, order and order["order"], order and order["amount_inr"])
    # Canonical JSON also distinguishes bool, floats and integers.
    match = json.dumps(proposal, sort_keys=True) == json.dumps(reference, sort_keys=True)
    return {
        "decision": ("REVIEW" if expected == "EXECUTE" else expected) if match else "REVIEW",
        "check": "matches simulated policy" if match else "proposal withheld",
        "tool": None, "arguments": {}, "payment_authorized": False,
    }
