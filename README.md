# Local LLM Checker

A static, local-first hardware planner for language, vision and image generation models. No backend or API keys. Inputs stay in the browser unless you choose to share a URL.

## Run and deploy

Serve this directory over HTTP (ES modules and JSON do not work reliably from `file:`):

```sh
python -m http.server 8000
```

Open `http://localhost:8000`. Run tests with `npm test` (Node 22+). For GitHub Pages, push to GitHub and select **Settings > Pages > Build and deployment > GitHub Actions**. The Pages workflow deploys pushes to `main` or `master`.

## How estimates work

All memory values are GiB (1 GiB = 1,073,741,824 bytes). For text models the estimate sums the selected GGUF file(s), a 0.5 GiB allowance for a roughly 4K-token context/KV cache, and 1 GiB runtime overhead. Vision models add a separate 1.5 GiB overhead and include the vision encoder file. These allowances are rough approximations, not architecture-specific measurements. Image generation uses checkpoint size plus 2 GiB for activations/runtime at approximately 512×512 and batch size 1, with no KV cache. FP32 files may be loaded differently by different runtimes. Higher resolutions, longer contexts, other applications, drivers and runtime settings can require substantially more memory.

The checker reserves 2 GiB of system/unified memory for the OS. For discrete GPUs it compares GPU capacity first and then combines dedicated VRAM with remaining system RAM for offload. Offload is an optimistic capacity estimate, not a promise of speed or runtime support; GPU runtime allocations and CPU-side copies can increase memory needs. Integrated GPUs use shared memory: enter zero dedicated VRAM rather than double-counting it. On Apple Silicon the shared pool is counted only once.

Results are filtered by task and ranked by Open LLM Leaderboard BBH where available; unscored models follow scored models. Scores describe unquantized base models, not the selected quantization, and are not directly measurements of coding, image, or vision quality. Only fitting models are recommended; the preferred quality quantization that fits entirely on GPU is selected before CPU offload. This small, curated list is not a comprehensive leaderboard. Verify the model's license and runtime compatibility before use.

The device selection changes the suggested app platform, not the memory calculation. GPU acceleration and offloading depend on the app, operating system, GPU model and drivers; verify their support before downloading. Recommendations do not validate that the selected device and GPU combination actually exists.

Model metadata and file sizes in `data/models.json` are sourced from the linked Hugging Face repositories. Benchmark source URLs point to machine-readable public leaderboard results. A model without a comparable score is explicitly unbenchmarked.

## Refreshing data

The weekly GitHub Actions workflow runs `python scripts/refresh_models.py`; it also supports manual dispatch. The script queries public Hub metadata for every explicitly curated file, including all shards and vision encoders, and refreshes download counts and verification dates. For models with an existing BBH score, it selects the latest public Open LLM Leaderboard result for the base model and reads its BBH normalized accuracy. It does not invent scores for other models. The refresh is all-or-nothing: a missing file, unavailable API, or malformed benchmark fails the workflow without replacing the existing catalog. Run `python -m unittest discover -s tests -p "test_*.py"` for the refresh tests.

The workflow pushes its updated catalog to the default branch. Configure repository Actions permissions to allow writing. Because pushes made with `GITHUB_TOKEN` do not trigger another push workflow, Pages also deploys after a successful refresh workflow.

## Live discovery and privacy

The browser separately requests the six newest public models from the Hugging Face Hub API. The feed is unbenchmarked by this checker, is not filtered for compatibility or safety, and is never used for recommendations. Hugging Face receives the normal network request (including your IP address); the checker does not send your hardware inputs. If the feed fails, the curated catalog still works and the feed can be retried. A copied setup link contains all form inputs; anyone with that link can see them.
