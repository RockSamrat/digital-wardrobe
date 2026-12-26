import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg, { type PoolClient } from "pg";
import { parseBackup } from "./backup.ts";
import type { Garment, GarmentDetails, Outfit, OutfitDetails, Wardrobe } from "./model.ts";
import { uploadChunkSize } from "./model.ts";
import { imageType, InputError } from "./validation.ts";
import { createPreview } from "./image-preview.ts";

type StoredGarment = Garment & { image: Uint8Array; mime: string };
const defaults = ["Tops", "Trousers", "Jackets and outerwear", "Knitwear", "Footwear", "Accessories"];
let pool: pg.Pool | undefined;
let ready: Promise<void> | undefined;

function database() {
  if (!pool) {
    const url = new URL(process.env.SUPABASE_DB_URL || "");
    for (const option of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl"]) url.searchParams.delete(option);
    const ca = readFileSync(resolve(process.cwd(), "prod-ca-2021.crt"), "utf8");
    pool = new pg.Pool({ connectionString: url.toString(), ssl: { ca, rejectUnauthorized: true }, max: 3, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000 });
    pool.on("error", () => { /* Idle connections are evicted by the pool. */ });
  }
  return pool;
}

async function transaction<T>(run: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    // Serialize wardrobe changes, including outfit references and backup restores.
    await client.query("SELECT pg_advisory_xact_lock(193884127)");
    const result = await run(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

function initialize() {
  ready ??= ensureSchema().catch(error => { ready = undefined; throw error; });
  return ready;
}

async function ensureSchema() {
  try {
    const result = await database().query("SELECT key FROM vestis.app_meta WHERE key = 'previews-v1'");
    if (result.rowCount) return;
  } catch (error) {
    const code = (error as { code?: string }).code;
    if (code !== "42P01" && code !== "3F000") throw error;
  }
  await transaction(async client => {
    await client.query(`
      CREATE SCHEMA IF NOT EXISTS vestis;
      REVOKE ALL ON SCHEMA vestis FROM PUBLIC, anon, authenticated;
      CREATE TABLE IF NOT EXISTS vestis.categories (
        id text PRIMARY KEY, name text NOT NULL, position bigserial
      );
      CREATE UNIQUE INDEX IF NOT EXISTS category_name ON vestis.categories (lower(name));
      CREATE TABLE IF NOT EXISTS vestis.garments (
        id text PRIMARY KEY, "createdAt" text NOT NULL, "categoryId" text NOT NULL REFERENCES vestis.categories(id),
        details jsonb NOT NULL, "imageVersion" text NOT NULL, mime text NOT NULL, image bytea NOT NULL, position bigserial
      );
      ALTER TABLE vestis.garments ADD COLUMN IF NOT EXISTS preview bytea;
      CREATE TABLE IF NOT EXISTS vestis.outfits (
        id text PRIMARY KEY, "createdAt" text NOT NULL, details jsonb NOT NULL, position bigserial
      );
      CREATE TABLE IF NOT EXISTS vestis.app_meta (key text PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS vestis.uploads (
        id text NOT NULL, part integer NOT NULL, total integer NOT NULL, bytes bytea NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (id, part)
      );
      REVOKE ALL ON ALL TABLES IN SCHEMA vestis FROM PUBLIC, anon, authenticated;
    `);
    const initialized = await client.query("INSERT INTO vestis.app_meta VALUES ('initialized') ON CONFLICT DO NOTHING");
    if (initialized.rowCount) {
      for (const name of defaults) {
        await client.query("INSERT INTO vestis.categories (id, name) VALUES ($1, $2)", [name.toLowerCase().replaceAll(" ", "-"), name]);
      }
    }
    await client.query("INSERT INTO vestis.app_meta VALUES ('previews-v1') ON CONFLICT DO NOTHING");
  });
}

async function run<T>(operation: (client: PoolClient) => Promise<T>) {
  await initialize();
  return transaction(operation);
}

async function readWardrobe(client: PoolClient | pg.Pool): Promise<Wardrobe> {
  // A single statement provides a consistent snapshot without acquiring the write lock.
  const result = await client.query<Wardrobe>(`
    SELECT
      COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name) ORDER BY position) FROM vestis.categories), '[]'::jsonb) AS categories,
      COALESCE((SELECT jsonb_agg(details || jsonb_build_object('id', id, 'createdAt', "createdAt", 'categoryId', "categoryId", 'imageVersion', "imageVersion") ORDER BY "createdAt" DESC, position DESC) FROM vestis.garments), '[]'::jsonb) AS garments,
      COALESCE((SELECT jsonb_agg(details || jsonb_build_object('id', id, 'createdAt', "createdAt") ORDER BY "createdAt" DESC, position DESC) FROM vestis.outfits), '[]'::jsonb) AS outfits
  `);
  return result.rows[0];
}

export async function closeStore() {
  await pool?.end();
  pool = undefined;
  ready = undefined;
}

export async function wardrobe() {
  await initialize();
  return readWardrobe(database());
}

export async function getImage(id: string) {
  await initialize();
  const result = await database().query<Pick<StoredGarment, "image" | "mime" | "imageVersion">>('SELECT image, mime, "imageVersion" FROM vestis.garments WHERE id = $1', [id]);
  return result.rows[0];
}

export async function getPreview(id: string) {
  await initialize();
  const result = await database().query<Pick<StoredGarment, "image" | "mime" | "imageVersion"> & { generated: boolean }>(`
    SELECT COALESCE(preview, image) AS image, CASE WHEN preview IS NULL THEN mime ELSE 'image/webp' END AS mime,
      "imageVersion", preview IS NOT NULL AS generated FROM vestis.garments WHERE id = $1
  `, [id]);
  const row = result.rows[0];
  if (!row || row.generated) return row;
  const preview = await createPreview(row.image);
  if (!preview) return row;
  await database().query('UPDATE vestis.garments SET preview = $1 WHERE id = $2 AND "imageVersion" = $3 AND preview IS NULL', [preview, id, row.imageVersion]);
  return { ...row, image: preview, mime: "image/webp", generated: true };
}

export function addCategory(name: string) {
  return run(async client => {
    const existing = await client.query("SELECT id FROM vestis.categories WHERE lower(name) = lower($1)", [name]);
    if (existing.rowCount) throw new InputError("That category already exists.", 409);
    await client.query("INSERT INTO vestis.categories (id, name) VALUES ($1, $2)", [randomUUID(), name]);
  });
}

async function insertGarment(client: PoolClient, garment: StoredGarment, preview: Buffer | null = null) {
  const { id, createdAt, categoryId, imageVersion, mime, image, ...details } = garment;
  await client.query('INSERT INTO vestis.garments (id, "createdAt", "categoryId", details, "imageVersion", mime, image, preview) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
    [id, createdAt, categoryId, JSON.stringify(details), imageVersion, mime, Buffer.from(image), preview]);
}

export async function saveGarment(id: string | undefined, data: GarmentDetails, image?: Uint8Array) {
  const mime = image && imageType(image);
  const preview = image ? await createPreview(image) : null;
  return run(async client => {
    const category = await client.query("SELECT id FROM vestis.categories WHERE id = $1", [data.categoryId]);
    if (!category.rowCount) throw new InputError("Choose an existing category.");
    if (!id) {
      if (!image || !mime) throw new InputError("Upload a garment image.");
      await insertGarment(client, { ...data, id: randomUUID(), createdAt: new Date().toISOString(), imageVersion: randomUUID(), image, mime }, preview);
      return;
    }
    const { categoryId, ...details } = data;
    const result = await client.query('UPDATE vestis.garments SET "categoryId" = $1, details = $2 WHERE id = $3', [categoryId, JSON.stringify(details), id]);
    if (!result.rowCount) throw new InputError("This garment no longer exists.", 404);
    if (image && mime) await client.query('UPDATE vestis.garments SET "imageVersion" = $1, image = $2, mime = $3, preview = $4 WHERE id = $5', [randomUUID(), Buffer.from(image), mime, preview, id]);
  });
}

export function favoriteGarment(id: string, favorite: boolean) {
  return run(async client => {
    const result = await client.query("UPDATE vestis.garments SET details = jsonb_set(details, '{favorite}', to_jsonb($1::boolean)) WHERE id = $2", [favorite, id]);
    if (!result.rowCount) throw new InputError("This garment no longer exists.", 404);
  });
}

export function deleteGarment(id: string) {
  return run(async client => {
    if (!(await client.query("DELETE FROM vestis.garments WHERE id = $1", [id])).rowCount) throw new InputError("This garment no longer exists.", 404);
    await client.query(`
      UPDATE vestis.outfits SET details = jsonb_set(details, '{placements}', (
        SELECT coalesce(jsonb_agg(layer ORDER BY position), '[]'::jsonb)
        FROM jsonb_array_elements(details->'placements') WITH ORDINALITY AS layers(layer, position)
        WHERE layer->>'garmentId' <> $1
      )) WHERE EXISTS (SELECT 1 FROM jsonb_array_elements(details->'placements') AS layer WHERE layer->>'garmentId' = $1)
    `, [id]);
  });
}

async function insertOutfit(client: PoolClient, outfit: Outfit) {
  const { id, createdAt, ...details } = outfit;
  await client.query('INSERT INTO vestis.outfits (id, "createdAt", details) VALUES ($1, $2, $3)', [id, createdAt, JSON.stringify(details)]);
}

export function saveOutfit(id: string | undefined, details: OutfitDetails) {
  return run(async client => {
    const ids = [...new Set(details.placements.map(layer => layer.garmentId))];
    const existing = await client.query("SELECT id FROM vestis.garments WHERE id = ANY($1::text[])", [ids]);
    if (existing.rowCount !== ids.length) throw new InputError("An outfit garment no longer exists.");
    if (id) {
      if (!(await client.query("UPDATE vestis.outfits SET details = $1 WHERE id = $2", [JSON.stringify(details), id])).rowCount) throw new InputError("This outfit no longer exists.", 404);
    } else await insertOutfit(client, { ...details, id: randomUUID(), createdAt: new Date().toISOString() });
  });
}

export function deleteOutfit(id: string) {
  return run(async client => {
    if (!(await client.query("DELETE FROM vestis.outfits WHERE id = $1", [id])).rowCount) throw new InputError("This outfit no longer exists.", 404);
  });
}

export function exportBackup() {
  return run(async client => {
    const data = await readWardrobe(client);
    const images = await client.query<{ id: string; image: Buffer }>("SELECT id, image FROM vestis.garments");
    const lookup = new Map(images.rows.map(row => [row.id, row.image]));
    return { format: "forma-wardrobe", version: 1, ...data, garments: data.garments.map(garment => ({ ...garment, image: lookup.get(garment.id)!.toString("base64") })) };
  });
}

export function restoreBackup(input: unknown, emptyOnly = false) {
  const { categories, garments, outfits } = parseBackup(input);
  return run(async client => {
    if (emptyOnly) {
      const existing = await readWardrobe(client);
      if (existing.garments.length || existing.outfits.length || existing.categories.length !== defaults.length ||
          existing.categories.some((category, index) => category.id !== defaults[index].toLowerCase().replaceAll(" ", "-"))) {
        throw new InputError("The cloud wardrobe already contains data. Migration stopped to avoid replacing it.", 409);
      }
    }
    await client.query("DELETE FROM vestis.outfits; DELETE FROM vestis.garments; DELETE FROM vestis.categories;");
    for (const category of categories) await client.query("INSERT INTO vestis.categories (id, name) VALUES ($1, $2)", [category.id, category.name]);
    for (const garment of garments.slice().reverse()) await insertGarment(client, garment);
    for (const outfit of outfits.slice().reverse()) await insertOutfit(client, outfit);
  });
}

const maxChunks = 256;

export function uploadChunk(id: string, part: number, total: number, bytes: Uint8Array) {
  if (!Number.isInteger(part) || !Number.isInteger(total) || part < 0 || part >= total || total > maxChunks ||
      !bytes.length || bytes.length > uploadChunkSize || (part < total - 1 && bytes.length !== uploadChunkSize)) throw new InputError("Invalid upload chunk.");
  return run(async client => {
    await client.query("DELETE FROM vestis.uploads WHERE created_at < now() - interval '1 day'");
    const result = await client.query("INSERT INTO vestis.uploads (id, part, total, bytes) VALUES ($1, $2, $3, $4) ON CONFLICT (id, part) DO UPDATE SET bytes = excluded.bytes WHERE vestis.uploads.total = excluded.total AND vestis.uploads.bytes = excluded.bytes", [id, part, total, Buffer.from(bytes)]);
    if (!result.rowCount) throw new InputError("The upload chunk conflicts with an earlier request.", 409);
  });
}

export function consumeUpload(id: string, maxBytes: number) {
  return run(async client => {
    const result = await client.query<{ part: number; total: number; bytes: Buffer }>("SELECT part, total, bytes FROM vestis.uploads WHERE id = $1 ORDER BY part", [id]);
    const rows = result.rows;
    if (!rows.length || rows.length !== rows[0].total || rows.some((row, index) => row.part !== index || row.total !== rows.length)) throw new InputError("The upload is incomplete.");
    const size = rows.reduce((sum, row) => sum + row.bytes.length, 0);
    if (size > maxBytes) throw new InputError("The upload is too large.");
    const bytes = Buffer.concat(rows.map(row => row.bytes), size);
    await client.query("DELETE FROM vestis.uploads WHERE id = $1", [id]);
    return bytes;
  });
}
