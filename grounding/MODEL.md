# AEGIS · Relative order selector

This small model classifies a request about **two** orders as referring to the older or newer one. It does not identify a customer, prove a purchase or authorize a refund. The browser Decision lab is a synthetic experiment. The Shopify connector uses exact order references.

## Method

The base model uses character TF-IDF features of lengths 2 through 5 with L2 normalization and a logistic classifier. Its 12 distinct training messages are taken from the original paired experiment. The adapted version adds 234 synthetic contrastive messages in English, Hindi and Hinglish. The vocabulary and IDF are refit and the earlier coefficients initialize the expanded classifier. The original examples receive weight six. This is a local scikit-learn model. Hosted Qwen training is separate.

For each of 80 synthetic accounts, two wording patterns in three languages each produce two opposing requests. The test set has 480 rows, 240 pairs and only 12 distinct phrasings. Exact train/test phrase overlap is checked in the export script. The authors could see the diagnostic templates when creating the augmentation. Generalization requires new customer-authored prompts. These counts measure raw order selection before any clarification rules.

| Correct | Base | Adapted |
|---|---:|---:|
| Total | 360/480 | 440/480 |
| Both sides | 120/240 | 200/240 |
| Direct | 240/240 | 240/240 |
| Keep and refund | 120/240 | 200/240 |
| English | 120/160 | 120/160 |
| Hindi | 120/160 | 160/160 |
| Hinglish | 120/160 | 160/160 |

The English contrast cases still fail on one side of each pair. Some generated language is formulaic or grammatically awkward. A small margin, missing time cue or selected conflict terms trigger clarification in the demo. Those heuristics are uncalibrated. Validate the order reference with the customer. Restrict use to experiments with synthetic data.

## Reproduce

From the repository root with Python 3.12, scikit-learn 1.8.0 and Node 24, run `python grounding/adapt.py`. The script rebuilds web/selector.js, checks JavaScript and Python predictions for all 480 rows and writes grounding/selector-results.json. Load web/selector.js before web/rank.js. Calling rankRequest with a message returns a raw score and a rank of 0 (older) or 1 (newer). The score is a signed margin, not a probability.

The open file format is a JSON object containing a bias and a map from each character sequence to its IDF and coefficient. No third-party language model weights are included.
