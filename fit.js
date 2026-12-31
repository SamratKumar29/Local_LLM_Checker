const GIB = 1024 ** 3;
export const SYSTEM_RESERVE = 2;

export function estimate(model, variant) {
  const weights = variant.files.reduce((sum, file) => sum + file.bytes, 0) / GIB;
  // Planning allowances, not measured allocations. Image inference has no KV cache.
  const cache = model.kind === "image" ? 0 : 0.5;
  const overhead = model.kind === "image" ? 2 : model.kind === "vision" ? 1.5 : 1;
  return { weights, cache, overhead, total: weights + cache + overhead };
}

export function classify(total, hardware) {
  if (!Number.isFinite(total) || total <= 0 || !Number.isFinite(hardware.ram) || hardware.ram <= 0 ||
      !Number.isFinite(hardware.vram) || hardware.vram < 0) throw new Error("Invalid memory amount");
  if (hardware.ram < SYSTEM_RESERVE) return "Won't fit";
  const ramAvailable = Math.max(0, hardware.ram - SYSTEM_RESERVE);
  if (hardware.unified) return total <= ramAvailable ? "Fits on GPU" : "Won't fit";
  if (total <= hardware.vram) return "Fits on GPU";
  if (total <= hardware.vram + ramAvailable) return "Needs CPU offload";
  return "Won't fit";
}

export function recommend(models, hardware, priority) {
  return models.filter(model => model.tasks.includes(priority)).map(model => {
    const options = model.variants.map(variant => {
      const memory = estimate(model, variant);
      return { variant, memory, status: classify(memory.total, hardware) };
    });
    const chosen = options.find(option => option.status === "Fits on GPU") ||
      options.find(option => option.status === "Needs CPU offload") || options[options.length - 1];
    return { model, ...chosen };
  }).sort((a, b) => {
    const aFit = a.status !== "Won't fit";
    const bFit = b.status !== "Won't fit";
    return Number(bFit) - Number(aFit) ||
      (b.model.benchmark?.score ?? -1) - (a.model.benchmark?.score ?? -1) ||
      a.memory.total - b.memory.total;
  });
}
