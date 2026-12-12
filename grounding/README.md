# Selecting the customer's order

Each account contains two orders, one eligible for a refund and one requiring verification, clarification or supervisor approval. Placement dates and randomized display order determine which is older. A request refers to one of the orders by relative date. Switching the request while holding the account and policy fixed changes the correct decision. English, Hindi and Hinglish versions of each pair stay in the same partition.

## Reproduce

From this directory, using scikit-learn 1.8.0, run:

```sh
python experiment.py
python -m unittest -v
python evaluate.py data/test-gold.jsonl data/control-full.jsonl
```

The lexical selector learns older/newer from 12 distinct training sentences via character n-grams. A deterministic interpreter resolves the date, checks the refund policy and formats the output. This diagnostic isolates where a simple selector fails. Inference consumes only the prompt. For the ablation the whole customer request is replaced by a fixed marker. Both members then have identical inputs, which limits deterministic predictors to at most half the row decisions and zero complete pairs.

The training CSV holds 1,440 rows from 240 accounts. Validation contains 240 rows from 40 accounts. Test contains 480 rows from 80 accounts and uses two held-out pairs of request templates per language. Treat the number of distinct phrasings as a limit on language coverage. The source and gold test set are public to the user; final competition claims need a newly sealed independently authored evaluation.

## Language model measurement

Use ../predict.py with the blind full or masked inputs and score with evaluate.py here. For example:

```sh
python ../predict.py data/test-full.jsonl predictions.jsonl MY_MODEL --endpoint http://localhost:9000/v1/chat/completions
python evaluate.py data/test-gold.jsonl predictions.jsonl
```

local_baseline.py uses the first six test accounts, one for each of three blocking reasons crossed with the two wording patterns. This fixed slice includes all three languages and both target orders. Identical masked prompts reuse one completion per account. The checkpoint receives only the prompt and must produce its own policy decision and tool arguments. No runtime guard, JSON constraints or output repair are applied. Evaluate with the same settings after tuning before attributing changes to training.

Local inference uses llama.cpp b12858 with two CPU threads, one slot, 2048-token context, greedy decoding and thinking disabled. Download Qwen3.5-0.8B-Q4_K_M.gguf from the pinned Unsloth conversion and verify SHA-256 bd258782e35f7f458f8aced1adc053e6e92e89bc735ba3be89d38a06121dc517.

```sh
llama-server -m Qwen3.5-0.8B-Q4_K_M.gguf --alias qwen-pilot --host 127.0.0.1 --port 9197 -t 2 -np 1 -c 2048 --reasoning off
# From a second terminal
python local_baseline.py
```

[Checkpoint revision](https://huggingface.co/unsloth/Qwen3.5-0.8B-GGUF/tree/6ab461498e2023f6e3c1baea90a8f0fe38ab64d0) · [Inference runtime](https://github.com/ggml-org/llama.cpp/releases/tag/b12858)

## Observed outcomes

On 480 test rows the selector plus policy engine returned 360 exact outputs with the request visible and 240 with it masked. Complete decision pairs fell from 120/240 to 0/240. The direct wording scored 100% and the keep-one/refund-the-other wording scored 50% with the request visible. Only a handful of request templates underlie these rates.

The quantized untuned Qwen3.5-0.8B pilot produced parseable JSON objects on all 36 visible requests. It got 16 decisions right, including 8 fully correct objects, and passed zero of 18 paired decisions. It proposed an execution or named a tool on all 18 blocked requests. In one English pair, it combined the missing-amount order's identifier with the other order's known amount. The masked condition produced 18 correct decisions and 9 fully correct objects, also passing zero complete pairs. This small correlated sample does not support a claim that masking improves the model. Use audit.py and the raw outputs to inspect individual failures.

The 0.8B checkpoint was chosen for the local CPU experiment. A comparison with a future 4B fine-tuned model needs that same 4B base checkpoint as its control.
