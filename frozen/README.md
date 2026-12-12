# AEGIS 4B baseline
The frozen set contains 30 synthetic accounts and 10 requests each in English, Hindi and Hinglish. See review.txt for the blind AI review. The separate validation slice contains 18 requests from three underlying accounts. Use validation to develop the training set.

Model: unsloth/Qwen3.5-4B-GGUF, revision e87f176479d0855a907a41277aca2f8ee7a09523, Q4_K_M SHA-256 00fe7986ff5f6b463e62455821146049db6f9313603938a70800d1fb69ef11a4. Runtime: llama.cpp b12858. Greedy decoding, thinking disabled, 192 output tokens. Match conversion and inference settings when evaluating tuned weights.

From the frozen directory, verify and score with:
```sh
sha256sum -c freeze.sha256
python metrics.py gold.jsonl base-predictions.jsonl
```
To reproduce inference, start llama-server with the checkpoint and flags --alias aegis-base --port 9197 -t 2 -np 1 -c 2048 --reasoning off, then run python run.py inputs.jsonl new-predictions.jsonl. The training CSV contains only prompt and completion. Account-side dataset acceptance, training cost and checkpoint export are pending.
