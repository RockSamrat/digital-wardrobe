import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import sharp from "sharp";
import { emptyGarment } from "../lib/model.ts";
import { closeStore } from "../lib/store.ts";

const directory = mkdtempSync(join(tmpdir(), "forma-wardrobe-"));
process.env.WARDROBE_DATA_DIR = directory;

const route = await import("../app/api/[...parts]/route.ts");
const png = await sharp({ create: { width: 1024, height: 512, channels: 4, background: { r: 128, g: 80, b: 60, alpha: 0.5 } } }).png().toBuffer();
const webp = Buffer.from("UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEADsD+JaQAA3AAAAAA", "base64");

after(() => {
  closeStore();
  rmSync(directory, { recursive: true, force: true });
});

async function request(path, method = "GET", data, status = 200) {
  const form = data instanceof FormData;
  const response = await route[method](new Request(`http://localhost/api/${path}`, {
    method, body: data === undefined || form ? data : JSON.stringify(data),
    headers: form ? undefined : { "Content-Type": "application/json" },
  }), { params: Promise.resolve({ parts: path.split("/") }) });
  assert.equal(response.status, status, response.ok ? path : await response.clone().text());
  return response.headers.get("Content-Type")?.startsWith("image/")
    ? { type: response.headers.get("Content-Type"), bytes: Buffer.from(await response.arrayBuffer()) }
    : response.json();
}

function clothing(details, image, type = "image/png") {
  const form = new FormData();
  form.set("details", JSON.stringify(details));
  if (image) form.set("image", new File([image], "photo", { type }));
  return form;
}

test("catalogue, canvas, atomic backup and restore, and restart persistence", async () => {
  const initial = await request("wardrobe");
  assert.deepEqual(initial.categories.map(category => category.name), ["Tops", "Trousers", "Jackets and outerwear", "Knitwear", "Footwear", "Accessories"]);
  assert.deepEqual(initial.garments, []);
  assert.deepEqual(initial.outfits, []);

  const { categories } = await request("categories", "POST", { name: "Formalwear" });
  const category = categories.at(-1);
  await request("categories", "POST", { name: "formalwear" }, 409);
  const details = { ...emptyGarment, name: "Test garment", categoryId: category.id, seasons: ["Winter"], tags: ["Tailored"] };
  await request("garments", "POST", clothing(details), 400);
  await request("garments", "POST", clothing(details, Buffer.from("invalid")), 400);
  const added = await request("garments", "POST", clothing(details, png));
  const [garment] = added.garments;
  assert.deepEqual(garment.tags, details.tags);
  assert.deepEqual(await request(`images/${garment.id}`), { type: "image/png", bytes: png });
  const previewUrl = `http://localhost/api/images/${garment.id}?v=${garment.imageVersion}&preview=1`;
  const previewContext = { params: Promise.resolve({ parts: ["images", garment.id] }) };
  const preview = await route.GET(new Request(previewUrl), previewContext);
  assert.equal(preview.status, 200);
  assert.equal(preview.headers.get("Content-Type"), "image/webp");
  assert.match(preview.headers.get("Cache-Control"), /immutable/);
  const metadata = await sharp(Buffer.from(await preview.arrayBuffer())).metadata();
  assert.equal(metadata.width, 768);
  assert.equal(metadata.height, 384);
  assert.equal(metadata.hasAlpha, true);
  const unchanged = await route.GET(new Request(previewUrl, { headers: { "If-None-Match": preview.headers.get("ETag") } }), previewContext);
  assert.equal(unchanged.status, 304);

  const metadataEdit = await request(`garments/${garment.id}`, "PUT", clothing({ ...details, notes: "Updated" }));
  assert.equal(metadataEdit.garments[0].imageVersion, garment.imageVersion);
  const edited = await request(`garments/${garment.id}`, "PUT", clothing({ ...details, name: "Edited garment" }, webp, "image/webp"));
  assert.notEqual(edited.garments[0].imageVersion, garment.imageVersion);
  const stalePreview = await route.GET(new Request(previewUrl), previewContext);
  assert.doesNotMatch(stalePreview.headers.get("Cache-Control"), /immutable/);
  assert.deepEqual(await request(`images/${garment.id}`), { type: "image/webp", bytes: webp });
  const starred = await request(`garments/${garment.id}`, "PATCH", { favorite: true });
  assert.equal(starred.garments[0].favorite, true);

  const first = { id: "layer-1", garmentId: garment.id, x: 35, y: 45, size: 55 };
  const second = { id: "layer-2", garmentId: garment.id, x: 57, y: 60, size: 30, rotation: -37.5 };
  const outfit = { name: "Test outfit", occasion: "Dinner", seasons: ["Winter"], placements: [first, second] };
  await request("outfits", "POST", { ...outfit, placements: [] }, 400);
  await request("outfits", "POST", { ...outfit, placements: [{ ...first, garmentId: "missing" }] }, 400);
  await request("outfits", "POST", { ...outfit, placements: [{ ...first, rotation: 181 }] }, 400);
  const saved = await request("outfits", "POST", outfit);
  assert.deepEqual(saved.outfits[0].placements, [first, second]);
  const outfitId = saved.outfits[0].id;
  await request(`outfits/${outfitId}`, "PUT", { ...outfit, placements: [second, first] });

  const backup = await request("backup");
  assert.deepEqual(backup.outfits[0].placements, [second, first]);
  assert.equal(backup.garments[0].image, webp.toString("base64"));
  await request("backup", "POST", { ...backup, garments: [{ ...backup.garments[0], image: "bad" }] }, 400);
  assert.deepEqual(await request("backup"), backup);

  const removed = await request(`garments/${garment.id}`, "DELETE");
  assert.deepEqual(removed.garments, []);
  assert.deepEqual(removed.outfits[0].placements, []);
  await request(`images/${garment.id}`, "GET", undefined, 404);
  await request(`outfits/${outfitId}`, "DELETE");
  const restored = await request("backup", "POST", backup);
  assert.deepEqual(restored.outfits[0].placements, [second, first]);
  assert.equal(restored.garments[0].favorite, true);
  assert.deepEqual(await request(`images/${garment.id}`), { type: "image/webp", bytes: webp });

  const processOutput = execFileSync(process.execPath, ["--experimental-strip-types", "--input-type=module", "-e",
    "import { wardrobe } from './lib/store.ts'; console.log(JSON.stringify(wardrobe()));"], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(processOutput), restored);
});

