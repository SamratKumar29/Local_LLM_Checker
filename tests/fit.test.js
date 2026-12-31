import test from "node:test";
import assert from "node:assert/strict";
import { classify, estimate, recommend } from "../fit.js";

const variant = bytes => ({ quantization: "Q4", files: [{ name: "weights", bytes }] });
test("classifies discrete GPU, offload and no fit at boundaries", () => {
  const hw = { vram: 4, ram: 8, unified: false };
  assert.equal(classify(4, hw), "Fits on GPU");
  assert.equal(classify(10, hw), "Needs CPU offload");
  assert.equal(classify(10.01, hw), "Won't fit");
  assert.equal(classify(2, { vram: 0, ram: 8, unified: false }), "Needs CPU offload");
  assert.equal(classify(2, { vram: 8, ram: 1, unified: false }), "Won't fit");
});
test("unified memory is counted once and reserves operating system memory", () => {
  const hw = { vram: 0, ram: 8, unified: true };
  assert.equal(classify(6, hw), "Fits on GPU");
  assert.equal(classify(6.01, hw), "Won't fit");
  assert.throws(() => classify(NaN, hw));
});
test("includes every shard and uses a separate image estimate", () => {
  const files = { files: [{ bytes: 1024 ** 3 }, { bytes: 1024 ** 3 }] };
  assert.deepEqual(estimate({ kind: "text" }, files), { weights: 2, cache: 0.5, overhead: 1, total: 3.5 });
  assert.deepEqual(estimate({ kind: "image" }, files), { weights: 2, cache: 0, overhead: 2, total: 4 });
});
test("picks a GPU-fitting quantization before offload and ranks only comparable scored models first", () => {
  const models = [
    { name: "unscored", kind: "text", tasks: ["chat"], benchmark: null, variants: [variant(1)] },
    { name: "scored", kind: "text", tasks: ["chat"], benchmark: { score: 50 }, variants: [variant(5 * 1024 ** 3), variant(1024 ** 3)] },
    { name: "image", kind: "image", tasks: ["image"], benchmark: null, variants: [variant(1)] }
  ];
  const ranked = recommend(models, { vram: 3, ram: 8, unified: false }, "chat");
  assert.deepEqual(ranked.map(item => item.model.name), ["scored", "unscored"]);
  assert.equal(ranked[0].memory.total, 2.5);
  assert.equal(ranked[0].status, "Fits on GPU");
});
