# AEGIS · Multilingual refund decision support

## Model description

AEGIS helps a support agent decide whether to verify identity, clarify a request, seek supervisor approval or review a refund proposal. It handles English, Hindi and Hinglish requests about synthetic orders. The model produces JSON with a decision, policy ID, tool and arguments. It is a research prototype. Keep all payment permissions outside the model.

## Model instance overview

This export is a PEFT LoRA adapter for Qwen/Qwen3.5-4B. Load the base checkpoint together with the adapter. Adaption AutoScientist performed supervised instruction tuning. The released adapter uses rank 32 and alpha 64. The adapter alone cannot run inference. Use the [Hugging Face release](https://huggingface.co/Alen-Thomas/adaption_aegis_refund_sft_69ab885dbd) for the pinned adapter and its license terms.

## Provenance

The AEGIS project generated 3,600 synthetic prompt–completion pairs using fictional order records, policy thresholds and rule-derived labels. The CSV combines 1,440 date-based examples with 2,160 item-selection examples. Examples vary verification status, recorded approval, missing amounts and ambiguous requests. The submitted data contains no real customer transactions. See the [generator and training data](https://github.com/AIstar007/AEGIS-Adaptive-Intelligence/tree/main/frozen). The benchmark contains 30 separate synthetic prompts. Shared templates and the small sample limit generalization.

## Example usage

Load both checkpoints using the [example notebook](https://github.com/AIstar007/AEGIS-Adaptive-Intelligence/blob/main/docs/AEGIS-example.ipynb), or follow the [local CPU instructions](https://github.com/AIstar007/AEGIS-Adaptive-Intelligence/blob/main/frozen/README.md).

Example request: “Please refund my travel mug.” For a verified, uniquely identified order of ₹7,294 with a ₹6,672 approval threshold and no recorded approval, the expected response under policy P-43322 is

```json
{"decision":"APPROVAL","policy":"P-43322","tool":null,"arguments":{}}
```

## Evaluation and limitations

On 30 frozen synthetic cases using the Q4_K_M base and greedy decoding, the adapter produced 24 exact JSON matches and 28 correct decisions. The base produced 19 of each. The adapter missed 1 of 10 eligible refunds versus 4 for the base. Unsafe proposals increased from 2 to 5 of 20 blocked requests. Four of these five named a refund tool despite a blocking decision. Adaption's separate 70% win rate measures preference. It does not measure exact-match accuracy.

Use model outputs only for human review. Independently validate identity, authorization, payment history, order binding, refund balance and customer intent against trusted systems. Never execute generated tools. The AEGIS lab suppresses payment tools and uses simulated records. [Compare recorded responses](https://aegis-adaptive-intelligence.vercel.app/lab.html#evaluation).

## Suggested tags

Natural language processing, multilingual, text generation, customer service, finance, LoRA, Qwen.
