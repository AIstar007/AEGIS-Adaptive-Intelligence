# AEGIS · Multilingual refund decisions

The current experiment evaluates Qwen3.5-4B Q4_K_M on 30 frozen English, Hindi and Hinglish cases. The untuned checkpoint returned 19 exact outputs, proposed refunds on 2 of 20 blocked requests and missed 4 of 10 eligible refunds. An independent AI reviewer checked the labels. These are synthetic examples with ten cases per language.

Run `python verify.py` with Python 3.12 to validate the training CSV, check frozen file hashes and reproduce the scores from saved predictions. This check runs offline using the standard library. See [inference settings](frozen/README.md), [raw outputs](frozen/base-predictions.jsonl), [metrics](frozen/results.json) and [review](frozen/review.txt).

## Training status

[The supervised training candidate](frozen/sft-candidate.csv) combines 1,440 date-based rows and 2,160 item-selection rows. Rebuild it with `python frozen/training.py`. Use only this CSV for the Adaption training experiment. Map prompt and completion in the Adaption app, check eligibility for Qwen/Qwen3.5-4B and review the credit estimate before launching. Hosted training and evaluation of tuned weights are pending. Keep credentials in the environment's secret store.

## Earlier experiments

The [order-selection pilot](grounding/README.md) includes the request-masking experiment and the 0.8B checkpoint. The original single-order experiment follows below. Their evaluation sets differ, so percentages across pilots cannot establish a training gain.

## Single-order pilot

Can a small language model change its proposed refund action when one governing fact changes, while still processing eligible requests? This pilot supplies a supervised training set, reference decisions and a paired evaluation for that question. Everything is synthetic. No tool moves money.

## Reproduce the experiment

Use Python 3.12. The generator, inference client, tests and scorer use the standard library. The lexical control was measured with scikit-learn 1.8.0.

```sh
python bench.py build
python -m unittest -v
python -m pip install scikit-learn==1.8.0
python control.py
python bench.py score --split test --predictions data/control-predictions.jsonl
```

To evaluate a model served by an OpenAI-compatible local inference server, specify its deployed model name and endpoint. Use a new prediction filename for each run. Input files exclude labels. Compare the same prompts, template, thinking mode, decoding settings, output limit and serving precision across checkpoints. Record model revision and server version. A truncated response or an extra explanation counts against exact output.

```sh
python predict.py data/test-inputs.jsonl base.jsonl MODEL_NAME --endpoint http://localhost:9000/v1/chat/completions
python bench.py score --split test --predictions base.jsonl
```

## What the data measures

Training contains 240 independently drawn order scenarios, validation 40, and test 80. Each contributes two related decisions in three request languages. All six rows stay together when splitting. The 1,440 training rows therefore represent 240 underlying situations. Validation and test each use their own request phrasings. All splits use the same four rule patterns and a common English policy template. Caller text sometimes claims manager approval. Only the account record supplies documented approval.

The four paired changes cover a threshold moving to exactly the requested amount, customer identity becoming unverified, the amount becoming unknown, and approval arriving. The reference engine prioritizes identity, missing amount, approval, then execution. A successful execution must name the refund tool and copy the order and amount. Every result must identify the applicable policy. These precedence rules describe this synthetic merchant only.

The control uses word unigram and bigram TF-IDF and logistic regression trained solely on the training partition. It predicts an action. Its exact structured-output score is consequently zero by construction. Decision accuracy and success on both siblings are the comparable metrics. An always-execute control gets half the decisions and zero complete pairs. Treat the order scenario as the statistical unit when estimating uncertainty. The three translations and two siblings are correlated.

## Adaption experiment

The CSV has prompt and completion columns for supervised training. The documented raw CSV workflow maps prompt to prompt and completion to completion. It is a reproducibility control. For the competition experiment, adapt a copy of training inputs, validate any changed monetary amount, policy threshold or approval fact, recompute labels and review translated samples. Keep both evaluation partitions out of augmentation and Visualize-driven data edits. Record source, transformation and accepted/rejected counts.

Run the untouched base checkpoint first. Use validation for prompt selection and checkpoint selection. Compare base, prompted base and SFT on a newly sealed final set after iterating on this published pilot. A deterministic oracle can find pipeline defects but cannot measure a model. Record account-visible model availability, the quoted credit cost, run ID, checkpoint revision and actual held-out scores before making a release claim.
