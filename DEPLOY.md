# Running the AEGIS demo

Use Python 3.12 in a virtual environment at the repository root.

```sh
python -m pip install -r requirements.txt
python -m unittest test_app
python -m uvicorn app:app --port 9021
```

Open http://127.0.0.1:9021 for the dashboard, /review.html for the review desk and /lab.html for the playground. FastAPI serves the pages and the API. The simulator takes trusted refund fields for a single order. It ignores customer claims. Use Evaluation to inspect the two-order benchmark and the recorded, quantized Qwen responses. The live panel sends customer text to the configured model only on an explicit run. Use synthetic requests.

## Hosting

The production build uses same-origin rewrites for the four public lab routes by default. Set API_ORIGIN to override the browser destination for a separate deployment.

1. [Create the Render service](https://render.com/deploy?repo=https://github.com/AIstar007/AEGIS-Adaptive-Intelligence) from the main branch with the included render.yaml. Choose the free plan. Confirm that /api/health returns status ok. The service also serves a standalone demo at its root.
2. [Import into Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAIstar007%2FAEGIS-Adaptive-Intelligence&env=API_ORIGIN) or import the existing GitHub repository directly. Keep the root directory at repository level. Set API_ORIGIN to the Render HTTPS origin. The included build writes this public origin into web/config.js. Only web/ goes into the static deployment.
3. Set WEB_ORIGIN on Render to the exact production Vercel origin without a trailing slash. Redeploy the API. Verify the Evaluation tab shows 19/30 exact responses. A sleeping Render instance may take time to wake.

## Optional live inference

On Render only, set HF_TOKEN to a Hugging Face inference token, DEMO_KEY to a separate high-entropy access code, and BASE_MODEL or TUNED_MODEL to the exact model IDs served by your provider. Share the demo code only with authorized testers. Each live click makes one request per configured model and may incur inference charges. Keep all credentials out of browser build variables and Git.

The default endpoint is https://router.huggingface.co/v1/chat/completions. Verify provider support for each model, especially custom checkpoints. For a dedicated endpoint, set HF_CHAT_URL to its trusted HTTPS chat completions URL. Both models must be served by that endpoint for simultaneous live comparison. Configure only TUNED_MODEL to compare a live tuned response against a saved baseline in Evaluation. Verify chat template compatibility and disable thinking in the provider configuration if necessary.

Live responses pass through an advisory policy check. Model calls never trigger payments. The recorded scores stay tied to the original quantized checkpoint. Rerun the frozen benchmark under matched serving settings before claiming an improvement.

## Adaption training on Render

Open the [API service](https://dashboard.render.com/web/srv-dcespv7f3r2c73etrc5g) and choose **Environment → Edit → Add variable**. Set ADAPTION_API_KEY to a fresh Adaption API key. Set TRAINING_ADMIN_KEY to a different, randomly generated secret of at least 32 characters. Keep it separate from DEMO_KEY. Save and deploy. Keep APPROVED_TRAINING_DATASET_ID unset until the price has been reviewed.

Use [Render API docs](https://aegis-refund-api.onrender.com/docs) directly. Choose **Authorize**, enter only the training admin secret in X-Training-Key and click Authorize. Use Try it out → Execute on these routes.

1. GET /api/training/check reads the account model catalog. Check that Qwen/Qwen3.5-4B supports supervised LoRA training.
2. POST /api/training/datasets creates a new raw dataset from frozen/sft-candidate.csv. Run once and retain the dataset ID. If interrupted, check the Adaption dashboard for the existing upload before retrying. This raw control skips Adaptive Data.
3. GET /api/training/datasets/{dataset_id} reports processing and recommended settings for 3,600 rows. Review the actual AutoScientist credit quote in Adaption for instruction training with LoRA and zero augmentation. The API does not enforce a spending cap. For guaranteed review at purchase time, confirm directly in Adaption and skip step 4.
4. Optional paid API launch after approval only. Set APPROVED_TRAINING_DATASET_ID on Render to the exact reviewed upload ID and redeploy. POST /api/training/datasets/{dataset_id}/train requires the JSON body `{"confirm":"START ONE PAID RUN"}`. Record the run ID and remove the approval variable after launch. Existing runs for that dataset are returned instead of launching another. Check the dashboard after a timeout.
5. GET /api/training/runs/{run_id} reports status and checkpoint availability. Use the Adaption dashboard to export and review the checkpoint before serving it. Log out of the API docs when done.


## Published adapter and recorded evaluation

The [evaluation page](https://aegis-adaptive-intelligence.vercel.app/lab.html#evaluation) reads web/comparison.json directly. Regenerate it with `python -m frozen.comparison` after changing predictions, then run `python verify.py`. The public adapter requires its Qwen base model and an adapter-aware server. Setting TUNED_MODEL to the Hub ID alone cannot provide live inference. See [local setup](frozen/README.md) for an isolated loopback configuration. The local launcher uses a temporary demo code and disables training for its process. Use a fresh clone with the original web/config.js so browser requests stay on the local origin.

## Free CPU Space for the trained adapter

1. From a fresh checkout run `python space/package.py ../AEGIS-Space`. The generated directory contains the lab and a Dockerfile. All weights come from public sources with pinned revisions and hashes.
2. At https://huggingface.co/new-space choose Docker, Blank, CPU Basic (free), and a name such as aegis-refund-lab. Use a dedicated Space secret named DEMO_KEY with a random value at least 32 characters long. No Adaption, Hugging Face or payment keys are needed.
3. Upload the contents of the generated folder at the Space root, keeping web and frozen as subfolders. Replace the blank template README.md and Dockerfile. Keep the hardware on the free tier. Allow time for about 3 GB of downloads and startup. Free Spaces can sleep and have limited concurrency.
4. Test the Playground with synthetic data. Run available models with the Space demo code. Check the response shows payment_authorized false. Share only the public Space URL. This runs independently of Vercel. The live request uses the browser's simulated order fields. Never trust those fields to authorize a transaction.

The server strips model tools and arguments from /api/infer. On disagreement with policy it returns REVIEW and withholds the proposal. Even a consistent EXECUTE proposal becomes REVIEW. Frozen requests use a pre-annotated order binding, including an empty binding for ambiguity. No target decision is used by the guard. Replay is a policy regression test and does not demonstrate automatic order resolution. The public comparison retains original, unfiltered model outputs for inspection.
