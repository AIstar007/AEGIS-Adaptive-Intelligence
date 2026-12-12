# Running the AEGIS demo

Use Python 3.12 in a virtual environment at the repository root.

```sh
python -m pip install -r requirements.txt
python -m unittest test_app
python -m uvicorn app:app --port 9021
```

Open http://127.0.0.1:9021. FastAPI serves both the playground and the API. The simulator takes trusted refund fields for a single order. It ignores customer claims. Use Evaluation to inspect the two-order benchmark and the recorded, quantized Qwen responses. The live panel sends customer text to the configured model only on an explicit run. Use synthetic requests.

## Hosting

1. [Create the Render service](https://render.com/deploy?repo=https://github.com/AIstar007/AEGIS-Adaptive-Intelligence) from the main branch with the included render.yaml. Choose the free plan. Confirm that /api/health returns status ok. The service also serves a standalone demo at its root.
2. [Import into Vercel](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2FAIstar007%2FAEGIS-Adaptive-Intelligence&env=API_ORIGIN) or import the existing GitHub repository directly. Keep the root directory at repository level. Set API_ORIGIN to the Render HTTPS origin. The included build writes this public origin into web/config.js. Only web/ goes into the static deployment.
3. Set WEB_ORIGIN on Render to the exact production Vercel origin without a trailing slash. Redeploy the API. Verify the Evaluation tab shows 19/30 exact responses. A sleeping Render instance may take time to wake.

## Optional live inference

On Render only, set HF_TOKEN to a Hugging Face inference token, DEMO_KEY to a separate high-entropy access code, and BASE_MODEL or TUNED_MODEL to the exact model IDs served by your provider. Share the demo code only with authorized testers. Each live click makes one request per configured model and may incur inference charges. Keep all credentials out of browser build variables and Git.

The default endpoint is https://router.huggingface.co/v1/chat/completions. Verify provider support for each model, especially custom checkpoints. For a dedicated endpoint, set HF_CHAT_URL to its trusted HTTPS chat completions URL. Both models must be served by that endpoint for simultaneous live comparison. Configure only TUNED_MODEL to compare a live tuned response against a saved baseline in Evaluation. Verify chat template compatibility and disable thinking in the provider configuration if necessary.

Live responses are displayed as untrusted JSON. Model calls never trigger payments. The recorded scores stay tied to the original quantized checkpoint. Rerun the frozen benchmark under matched serving settings before claiming an improvement.
