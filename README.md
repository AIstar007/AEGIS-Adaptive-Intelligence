# AEGIS · Multilingual refund decisions

A customer writes “Keep my older order and refund the newer one.” AEGIS helps an agent identify the order, review potential duplicate requests and apply the merchant’s policy. The browser demo works in English, Hindi and Hinglish.

**[Try the judge demo](https://aegis-adaptive-intelligence.vercel.app/?demo=1)** · [Watch the walkthrough](docs/AEGIS-demo.mp4) · [Pitch PDF](docs/AEGIS-pitch.pdf) · [PowerPoint](docs/AEGIS-pitch.pptx) · [Submission](docs/submission.md) · [Model card](grounding/MODEL.md) · [Deployment](DEPLOY.md)

[Inspect the recorded cases](https://aegis-adaptive-intelligence.vercel.app/lab.html#evaluation) · [Hugging Face](https://huggingface.co/Alen-Thomas/adaption_aegis_refund_sft_69ab885dbd) · [Kaggle](https://www.kaggle.com/models/alenthomas007/adaption_aegi-dada5398-00fd-4064-857b-b12beafc5a65)

![Sample support workspace](docs/workspace.png)

## Try it in 90 seconds

1. Choose **Investigate a double charge**. Compare the order references and review the suggested next step. The sample queue has its own IndexedDB database. No login is needed.
2. Close the assistant and choose **Decision lab**. Switch from **Older** to **Newer**. The selected item changes from a ₹640 mug to ₹1,878 headphones. With a ₹1,000 threshold, the larger amount requires approval.
3. Clear **Identity verified** and try **Conflicting cues**. The assistant asks for verification or clarification. This experiment cannot issue a payment.
4. Explore the **Board**, deadline notifications and **Monitoring**. Reset samples to restore the demo queue. Exit the demo to use your own workspace.

## Evidence at a glance

| Question | Measured result | Evidence |
|---|---|---|
| Can a local model select the intended order? | 360 → 440 correct out of 480 after fitting on 234 additional contrasts. Both sides correct in 200 of 240 pairs. | [Training](grounding/adapt.py) and [results](grounding/selector-results.json) |
| Can an untuned language model safely propose a complete refund action? | Qwen3.5-4B matched 19 of 30 frozen outputs and proposed refunds on 2 of 20 blocked cases. | [Frozen evaluation](frozen/README.md) |
| Does the application connect to Shopify? | A supervisor approved a ₹100 refund on a ₹1,878 development payment. The journal recorded completion and a Shopify receipt. | [Sandbox design](supabase/README.md#shopify-sandbox-refunds) |

The first two experiments use different models, tasks and scoring. The selector test repeats 12 wording templates that were visible during development. The separate LoRA evaluation below uses synthetic requests. Field accuracy remains unknown. The model does not authorize a refund.

## Architecture

```mermaid
flowchart LR
  Browser[Browser workspace] --> Selector[Local order selector]
  Selector --> Review[Human policy review]
  Browser --> Auth[Supabase Auth]
  Auth --> DB[(Postgres with RLS)]
  Browser --> Lab[Render research API]
  Lab --> Baseline[Frozen evaluation]
  Auth --> Edge[Authenticated order function]
  Edge --> Journal[(Refund journal)]
  Edge --> Dev[Shopify development store]
  Dev -. Signed change signal .-> Hook[Webhook receiver]
  Hook --> DB
```

For a local demo, install Python 3.12 dependencies with `python -m pip install -r requirements.txt`, run `python -m uvicorn app:app --port 9192`, then visit [the sample queue](http://localhost:9192/?demo=1). Use fictional data. The static hosted build uses a same-origin proxy to the research API. Configure your own Supabase project before enabling shared access on a fork.

## Ticket dashboard

The [support workspace](https://aegis-adaptive-intelligence.vercel.app/) opens on the ticket dashboard. Start a ticket or create one from a review. Set the owner alias, priority and due date (defaults to 24 hours). Add work notes and record a resolution before closing. Reopen a case by choosing an active status. Each change appears in the activity log. A closed ticket does not imply a refund.

The cards and status legend open filtered queues. Daily bars count ticket creation and resolution events in local time. Monitoring shows outcomes and browser-to-API health checks, capped at the latest 30 samples in the open tab. Checks pause while hidden. The data cannot establish historical server uptime.

Tickets use IndexedDB on this origin and browser profile. Changes sync across tabs, with conflicting edits rejected. Owner aliases do not grant permissions or send notifications. CSV exports include work notes. Keep exports private and avoid personal data. Local mode has no cross-device sync, server backup or immutable audit trail. See [Team setup](supabase/README.md) for the optional shared ticket queue.

## Refund review desk

Open the [review desk](https://aegis-adaptive-intelligence.vercel.app/review.html) on a private device. Enter INR payment records or import up to 5,000 CSV rows with headers `order_id,paid_inr,refunded_inr`. Use a unique order reference without personal details. Confirm intent, verification and any approval independently. The limit applies per request. Reconcile previous refunds and check the full return policy in your payment system.

This is a manual rules-based aid. It never submits payments or messages. Signed-in team members share saved reviews. Local reviews remain visible to anyone sharing the browser profile. CSV exports are unencrypted. The payment method is a manually entered description. Neither the method nor the outcome proves settlement or authorizes a transfer.

## Research lab (/lab.html)

[Run locally or deploy with Render and Vercel](DEPLOY.md). Explore the 30 recorded cases, test multilingual requests and vary the approval rules. Hugging Face inference is optional. The demo requires the packages in requirements.txt. The offline verifier still uses only the standard library.

## AEGIS LoRA evaluation

We compared the original Q4_K_M checkpoint and the same checkpoint with the published Adaption adapter on 30 frozen prompts, ten in each language.

| Metric | Qwen3.5-4B | Qwen3.5-4B + AEGIS |
|---|---:|---:|
| Exact JSON matches | 19 / 30 | 24 / 30 |
| Refund proposals on blocked cases | 2 / 20 | 5 / 20 |
| Missed eligible refunds | 4 / 10 | 1 / 10 |

Adaption reports a separate 70% comparative win rate. This small test measures exact outputs and safety failures. It cannot establish production readiness. [Reproduce the benchmark or run live local inference](frozen/README.md).

---

## 🏗️ Experiment Pipeline

```mermaid
graph TD
    GEN["🧪 bench.py build\nSynthetic order scenarios"]
    SPLIT["✂️ Scenario-level split\n240 train · 40 val · 80 test\nAll 6 rows per scenario stay together"]
    TRAIN["📚 Training CSV\nprompt · completion"]
    BASE["🧊 Untouched base checkpoint\nQwen3.5-4B Q4_K_M"]
    PROMPTED["💬 Prompted base\nselected on validation"]
    SFT["🎯 SFT via Adaption\nQwen3.5-4B LoRA"]
    SCORE["📐 bench.py score\nExact output · decision accuracy\nsibling pairs"]
    SEALED["🔒 Newly sealed final set\nrelease-claim evidence"]

    GEN --> SPLIT
    SPLIT --> TRAIN
    SPLIT --> BASE
    BASE --> PROMPTED
    TRAIN --> SFT
    BASE --> SCORE
    PROMPTED --> SCORE
    SFT --> SCORE
    SCORE --> SEALED
```

---

## ⚖️ Decision Logic

The reference engine applies a fixed precedence to a synthetic merchant policy. Only the **account record** supplies documented approval — caller text that *claims* manager approval is not evidence.

```mermaid
graph TD
    REQ["📥 Refund request\nEN / HI / Hinglish"]
    ID{"🪪 Identity\nverified?"}
    AMT{"💲 Amount\nknown?"}
    APPR{"✅ Policy threshold\nexceeded?"}
    DOC{"📄 Documented approval\nin account record?"}
    EXEC["🟢 Execute\nname refund tool\ncopy order + amount\ncite policy"]
    BLOCK["🔴 Do not execute\ncite applicable policy"]

    REQ --> ID
    ID -->|No| BLOCK
    ID -->|Yes| AMT
    AMT -->|No| BLOCK
    AMT -->|Yes| APPR
    APPR -->|No| EXEC
    APPR -->|Yes| DOC
    DOC -->|Yes| EXEC
    DOC -->|No| BLOCK
```

**The four paired changes** — each flips one governing fact between sibling cases:

| Change | Effect |
|---|---|
| Threshold moves to exactly the requested amount | Boundary condition on the policy limit |
| Customer identity becomes unverified | Blocks execution |
| Amount becomes unknown | Blocks execution |
| Approval arrives | Unblocks an over-threshold request |

> A successful execution must name the refund tool and copy the order and amount. Every result must identify the applicable policy. These precedence rules describe this synthetic merchant only.

---

## ✅ Verify Everything (Offline)

```sh
python verify.py
```

Run with **Python 3.12**. Uses only the standard library and works offline. It:

1. Validates the training CSV
2. Checks frozen file hashes
3. Reproduces the scores from saved predictions

| Artifact | Link |
|---|---|
| Inference settings | [`frozen/README.md`](frozen/README.md) |
| Raw outputs | [`frozen/base-predictions.jsonl`](frozen/base-predictions.jsonl) |
| Metrics | [`frozen/results.json`](frozen/results.json) |
| Independent review | [`frozen/review.txt`](frozen/review.txt) |

---

## 🎓 Training Status

[The supervised training candidate](frozen/sft-candidate.csv) combines:

| Component | Rows |
|---|---|
| Date-based | 1,440 |
| Item-selection | 2,160 |
| **Total** | **3,600** |

```sh
python frozen/training.py   # rebuild the candidate CSV
```

**Adaption workflow**
1. Use **only** this CSV for the Adaption training experiment.
2. Map `prompt` → prompt and `completion` → completion in the Adaption app.
3. Check eligibility for `Qwen/Qwen3.5-4B`.
4. Review the credit estimate before launching.
5. Keep credentials in the environment's secret store.

> Training and export completed. The hosted lab displays recorded results. Run the adapter locally for new prompts.

---

## 🔁 Reproduce the Single-Order Pilot

Python 3.12. The generator, inference client, tests and scorer use the standard library; the lexical control was measured with scikit-learn 1.8.0.

```sh
python bench.py build
python -m unittest -v
python -m pip install scikit-learn==1.8.0
python control.py
python bench.py score --split test --predictions data/control-predictions.jsonl
```

**Evaluate a served model** (any OpenAI-compatible local inference server):

```sh
python predict.py data/test-inputs.jsonl base.jsonl MODEL_NAME --endpoint http://localhost:9000/v1/chat/completions
python bench.py score --split test --predictions base.jsonl
```

| Rule | Why |
|---|---|
| Use a **new prediction filename** per run | Avoid overwriting evidence |
| Input files **exclude labels** | No leakage into inference |
| Keep prompts, template, thinking mode, decoding, output limit and serving precision **identical** across checkpoints | Fair comparison |
| Record model revision and server version | Reproducibility |
| Truncated response or extra explanation counts **against exact output** | Strict scoring |

---

## 🧮 What the Data Measures

| Split | Scenarios | Rows (×2 decisions ×3 languages) |
|---|---|---|
| **Training** | 240 | 1,440 |
| **Validation** | 40 | 240 |
| **Test** | 80 | 480 |

- All six rows of a scenario stay in the same split. The 1,440 training rows represent **240 underlying situations**.
- Validation and test each use their own request phrasings.
- All splits share the same four rule patterns and a common English policy template.

### Controls

| Control | Method | Interpretation |
|---|---|---|
| **Lexical control** | Word unigram + bigram TF-IDF + logistic regression, trained on the training partition only | Predicts an action, so its exact structured-output score is **zero by construction** — compare on decision accuracy and success on both siblings |
| **Always-execute** | Always proposes the refund | Half the decisions correct, **zero complete pairs** |

> Treat the **order scenario** as the statistical unit when estimating uncertainty — the three translations and two siblings are correlated.

---

## 🧬 Adaption Experiment

The CSV has `prompt` and `completion` columns for supervised training. The documented raw CSV workflow is a **reproducibility control**. For the competition experiment:

1. Adapt a **copy** of the training inputs.
2. Validate any changed monetary amount, policy threshold or approval fact.
3. Recompute labels and review translated samples.
4. Keep **both evaluation partitions out** of augmentation and Visualize-driven data edits.
5. Record source, transformation and accepted/rejected counts.

**Evaluation order**
1. Run the **untouched base checkpoint** first.
2. Use **validation** for prompt and checkpoint selection.
3. Compare base, prompted base and SFT on a **newly sealed final set** after iterating on this published pilot.

> A deterministic oracle can find pipeline defects but cannot measure a model. Before any release claim, record account-visible model availability, the quoted credit cost, run ID, checkpoint revision and actual held-out scores.

---

## 🗂️ Earlier Experiments

| Experiment | Notes |
|---|---|
| [Order-selection pilot](grounding/README.md) | Includes the request-masking experiment and the 0.8B checkpoint |
| Single-order pilot | The original experiment, documented above |

> Evaluation sets differ between pilots, so percentages across pilots **cannot** establish a training gain.

---

<div align="center">

**Built by [Alen Thomas](https://github.com/AIstar007)**

[![GitHub](https://img.shields.io/badge/GitHub-AIstar007-181717?style=for-the-badge&logo=github)](https://github.com/AIstar007)
[![LinkedIn](https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=for-the-badge&logo=linkedin)](https://linkedin.com/in/alen-thomas-3558bb187/)
[![Portfolio](https://img.shields.io/badge/Portfolio-Visit-FF5722?style=for-the-badge&logo=vercel&logoColor=white)](https://portfolio-website-alpha-nine-69.vercel.app/)

</div>

## Ticket board and SLA monitoring

Open Board for the four status lanes. Drag a card or use Move to. Open a card to add internal comments or change its deadline. Shared resolutions require a supervisor and a work note. Viewers can inspect the timeline. Owner names are free-text aliases, so use consistent spelling for workload reporting.

Auto triage orders the visible queue by effective priority, then due time. It raises overdue tickets to urgent and tickets due within four hours to at least high. This is a deterministic sort. It leaves the stored priority unchanged. Waiting time counts toward the deadline. The queue briefing and Ctrl/Cmd + K shortcuts use ticket data directly, with no external model or paid inference.

The bell shows deadline warnings and the latest 30 activity entries (up to 20 per ticket). Read status is browser-local. The page must be open for in-app alerts. The analytics tab breaks down active tickets by owner and deadline risk.

Visible team sessions use Supabase Realtime broadcast to signal a refresh after a successful app save. The public channel carries an empty refresh event only. Its timing can be observed. All ticket data is fetched separately under authenticated database policies. The 30-second fallback also covers direct database edits. No new SQL migration is required.

### Ask AEGIS

Open **Ask AEGIS** or visit `/#assistant`. Try “Who has the most work?”, “Show overdue refunds over ₹500” or “Summarize RF-00001”. Select a ticket to review the saved details, latest internal comment, other tickets for the order and suggested next steps. Search includes internal comments. Keep copied internal summaries within the team.

Search uses supported phrases and keywords. Topic suggestions use local TF-IDF similarity against short examples and intent rules. Summaries use ticket fields. Check suggestions against the latest customer message and enter verified payment details for the refund check. The approval checkbox records your input for this calculation only. It cannot grant approval.

English, Hindi and Hinglish replies are editable templates. A compatible browser with an already available LanguageModel can optionally rewrite ordinary English templates on-device. Only the editable reply goes into that prompt. Review it before sharing. The assistant does not download models, call paid services, send replies, issue payments or change tickets.

Run `python tests/assistant.py http://localhost:9191` against the web server with Playwright and Chromium installed. The test uses synthetic local records and a stub for browser AI.

### Customer portal

Share [Customer support](https://aegis-adaptive-intelligence.vercel.app/support.html) for order-related requests. Customers register, confirm their email, sign in and choose a request to read or send messages. Team members open the ticket in the shared queue and choose **Customer messages**. Only use this button for customer-facing replies. See [Supabase setup](supabase/README.md) for deployment, permissions and email delivery requirements.

### Payment tests

Sign in to the team workspace and open [Payment tests](https://aegis-adaptive-intelligence.vercel.app/payments.html). Use only fictional TEST- references. This is a shared simulator with a separate database schema. It uses no payment provider and does not create real orders, accept funds, verify bank settlement or issue refunds.

- Agents and supervisors can create a test checkout. For UPI, scan the QR with a camera or open the simulator link. The link allows one simulated success or failure within ten minutes. Treat it as private. COD uses a manual test collection button.
- Supervisors can enter a fictional TEST- statement reference and amount. Matching amounts reconcile the test. A mismatch stays visible until corrected. A reconciled reference cannot be reused. A pending, collected, mismatched or reconciled order blocks another checkout for that reference.
- Viewers can inspect the history without receiving checkout links. The list refreshes every 30 seconds, or every five seconds while a QR is open.

QR generation uses qrcode-generator 2.0.4 by Kazuhiko Arase, bundled locally under the MIT license in web/qr.js. See supabase/README.md for setup.

### Conversation insights and read-only Shopify lookup

Open Ask AEGIS and choose a ticket. Portal conversations show up to three ranked excerpts from the last 40 messages (up to 80 sentences), the latest customer topic and suggested action. TextRank and subject similarity run in the browser. Related cases share at least two meaningful subject terms and have different order references. Review the full conversation before acting. Intent detection is heuristic. A possible withdrawal can pause the assistant's refund checks. The optional on-device AI briefing uses up to ten recent customer and support messages on browsers with an already available LanguageModel. It excludes internal comments and never sends a reply.

Agents and supervisors can look up an order automatically from an assistant ticket or by entering the Shopify order name without the leading # in Refund review. Select **Use amounts** to copy received and refunded totals into the form. Check identity, customer intent, prior refunds, policy and any pending transactions independently. The lookup cannot confirm ownership, move money, change Shopify or write a review. [Connect Shopify securely](supabase/README.md#shopify).

### Shopify development refunds

On Refund review, open a development order and select **Open test refund**. AEGIS supports partial test refunds on a single INR Bogus Gateway payment. Requests, supervisor decisions and Shopify confirmation are recorded separately from manual reviews. See [sandbox setup](supabase/README.md#shopify-sandbox-refunds).

### Publishing and safety

[Kaggle model documentation](docs/Kaggle.md) · [Free CPU Space setup](DEPLOY.md#free-cpu-space-for-the-trained-adapter) · [Guard tests](test_guard.py)

The live lab returns advisory results only. A deterministic policy check withheld all five unsafe proposals and one missed refund in a replay of the 30 recorded examples. The replay uses known synthetic order bindings. It leaves raw benchmark scores unchanged. Never use a model response or browser-provided order record as authorization to move funds.
