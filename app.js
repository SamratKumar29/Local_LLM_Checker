import { recommend } from "./fit.js";

const form = document.querySelector("#checker");
const results = document.querySelector("#results");
const gpu = form.elements.gpu;
const vram = form.elements.vram;
const ram = form.elements.ram;
let models;

function updateMemoryFields() {
  const unified = gpu.value === "apple";
  document.querySelector("#vram-field").hidden = unified;
  vram.disabled = unified;
  document.querySelector("#ram-label").textContent = unified ? "Unified memory" : "System RAM";
  document.querySelector("#memory-note").textContent = unified
    ? "Unified memory is shared by the GPU, CPU and operating system."
    : "Enter dedicated VRAM. Shared GPU memory is not additional VRAM.";
}

function readInputs() {
  return { device: form.elements.device.value, gpu: gpu.value, vram: gpu.value === "apple" ? 0 : Number(vram.value), ram: Number(ram.value), priority: form.elements.priority.value };
}

function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

function link(text, href) {
  const element = node("a", text);
  element.href = href;
  element.target = "_blank";
  element.rel = "noopener noreferrer";
  return element;
}

function render() {
  if (!models || !form.reportValidity()) return;
  const input = readInputs();
  const ranked = recommend(models, { ...input, unified: input.gpu === "apple" }, input.priority);
  const viable = ranked.filter(item => item.status !== "Won't fit").slice(0, 3);
  results.replaceChildren();
  if (!viable.length) {
    const empty = node("div", "", "empty-state");
    empty.append(node("h3", "No matches fit this setup."), node("p", "Try more memory or another task. These are conservative estimates."));
    if (ranked.length) {
      const smallest = ranked.reduce((best, item) => item.memory.total < best.memory.total ? item : best);
      empty.append(node("p", `Smallest option: ${smallest.model.name} — ${smallest.status} (~${smallest.memory.total.toFixed(1)} GiB).`));
    }
    results.append(empty);
    return;
  }
  viable.forEach(({ model, variant, memory, status }, index) => {
    const card = node("article", "", "model-card");
    const top = node("div", "", "card-top");
    top.append(node("span", `0${index + 1} / RECOMMENDED`, "card-index"), node("span", status, status === "Fits on GPU" ? "badge fit" : "badge offload"));
    card.append(top, node("h3", model.name), node("p", `${model.parameters} parameters · ${variant.quantization}`, "model-subtitle"));
    const metrics = node("div", "", "metrics");
    metrics.append(node("div", `~${memory.total.toFixed(1)} GiB`, "memory-value"), node("div", `EST. MEMORY  /  ${memory.weights.toFixed(2)} GiB WEIGHTS`, "metric-label"));
    card.append(metrics);
    const why = model.benchmark ? `Picked for ${input.priority}; BBH ${model.benchmark.score.toFixed(1)}% on the unquantized base model.` : `Picked for ${input.priority}; no comparable leaderboard score is available.`;
    card.append(node("p", why, "why"));
    const platform = input.device.startsWith("windows") ? "Windows" : "macOS";
    const action = model.kind === "image"
      ? `Try ComfyUI for ${platform}; download the checkpoint listed below.`
      : model.kind === "vision"
        ? `Try LM Studio for ${platform}; download both the model and vision encoder.`
        : `Try LM Studio for ${platform}; search the repository and download the listed files.`;
    card.append(node("p", action, "run-note"), node("p", `Files: ${variant.files.map(file => file.name).join(" + ")}`, "files"));
    const links = node("div", "", "card-links");
    links.append(link("Hugging Face ↗", `https://huggingface.co/${model.repo}`));
    if (model.benchmark) links.append(link("Benchmark ↗", model.benchmark.source));
    links.append(node("span", `${model.license} · verified ${model.lastVerified}`));
    card.append(links);
    results.append(card);
  });
  const excluded = ranked.filter(item => item.status === "Won't fit");
  if (excluded.length) {
    const details = node("details", "", "excluded");
    details.append(node("summary", `${excluded.length} matching ${excluded.length === 1 ? "model" : "models"} won't fit`));
    for (const item of excluded) details.append(node("p", `${item.model.name} · ${item.status} · ~${item.memory.total.toFixed(1)} GiB (${item.variant.quantization})`));
    results.append(details);
  }
}

gpu.addEventListener("change", updateMemoryFields);
form.addEventListener("submit", event => { event.preventDefault(); render(); });
document.querySelector("#share").addEventListener("click", async () => {
  const message = document.querySelector("#share-message");
  if (!form.reportValidity()) return;
  const url = new URL(location.href);
  url.search = new URLSearchParams(Object.entries(readInputs())).toString();
  try { await navigator.clipboard.writeText(url.href); message.textContent = "Setup link copied."; }
  catch { message.textContent = `Copy this link: ${url.href}`; }
});

for (const [key, value] of new URLSearchParams(location.search)) {
  const field = form.elements.namedItem(key);
  if (field && ["device", "gpu", "vram", "ram", "priority"].includes(key)) field.value = value;
}
updateMemoryFields();
try {
  const response = await fetch("./data/models.json");
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data.models)) throw new Error("Invalid model data");
  models = data.models;
  form.querySelector('button[type="submit"]').disabled = false;
  if (location.search && form.checkValidity()) render();
} catch (error) {
  results.replaceChildren(node("p", `Could not load model data: ${error.message}. Serve this site over HTTP and try again.`, "error"));
}

const latest = document.querySelector("#latest");
const retryLatest = document.querySelector("#retry-latest");
async function loadLatest() {
  retryLatest.hidden = true;
  latest.replaceChildren(node("p", "Loading latest models…", "latest-status"));
  try {
    const url = new URL("https://huggingface.co/api/models");
    url.search = new URLSearchParams({ sort: "createdAt", direction: "-1", limit: "6" });
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const entries = await response.json();
    if (!Array.isArray(entries)) throw new Error("Unexpected response");
    const valid = entries.filter(entry => typeof entry.id === "string" && /^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/.test(entry.id));
    latest.replaceChildren();
    if (!valid.length) {
      latest.append(node("p", "No public models were returned. Try again later.", "latest-status"));
      return;
    }
    for (const entry of valid) {
      const card = node("article", "", "latest-card");
      const name = link(entry.id, `https://huggingface.co/${entry.id}`);
      name.className = "latest-name";
      const task = typeof entry.pipeline_tag === "string" ? entry.pipeline_tag : "Task not specified";
      const downloads = Number.isSafeInteger(entry.downloads) && entry.downloads >= 0 ? `${entry.downloads.toLocaleString()} downloads` : "Downloads unavailable";
      card.append(node("span", "UNBENCHMARKED", "latest-tag"), name, node("p", task, "latest-task"), node("span", downloads, "latest-downloads"));
      latest.append(card);
    }
  } catch (error) {
    latest.replaceChildren(node("p", `Live Hugging Face feed unavailable: ${error.message}. Your curated recommendations still work.`, "latest-status error"));
    retryLatest.hidden = false;
  }
}
retryLatest.addEventListener("click", loadLatest);
loadLatest();
