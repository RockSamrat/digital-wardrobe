import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Category, Garment, GarmentDetails, Outfit, OutfitDetails, Wardrobe } from "./model.ts";
import { maxImageSize } from "./model.ts";
import { date, field, garmentDetails, identifier, imageType, InputError, list, outfitDetails, record } from "./validation.ts";

type StoredGarment = Garment & { image: Uint8Array; mime: string };
let connection: DatabaseSync | undefined;
const defaults = ["Tops", "Trousers", "Jackets and outerwear", "Knitwear", "Footwear", "Accessories"];

function db() {
  if (connection) return connection;
  const directory = resolve(process.env.WARDROBE_DATA_DIR || "data");
  mkdirSync(directory, { recursive: true });
  const database = new DatabaseSync(resolve(directory, "wardrobe.sqlite"));
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS categories (
      id TEXT PRIMARY KEY, name TEXT NOT NULL COLLATE NOCASE UNIQUE
    );
    CREATE TABLE IF NOT EXISTS garments (
      id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, categoryId TEXT NOT NULL REFERENCES categories(id),
      details TEXT NOT NULL, imageVersion TEXT NOT NULL, mime TEXT NOT NULL, image BLOB NOT NULL
    );
    CREATE TABLE IF NOT EXISTS outfits (id TEXT PRIMARY KEY, createdAt TEXT NOT NULL, details TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY);
    BEGIN IMMEDIATE;
  `);
  try {
    const initialized = database.prepare("INSERT OR IGNORE INTO app_meta VALUES ('initialized')").run();
    if (initialized.changes) {
      const insert = database.prepare("INSERT INTO categories VALUES (?, ?)");
      for (const name of defaults) insert.run(name.toLowerCase().replaceAll(" ", "-"), name);
    }
    database.exec("COMMIT");
    connection = database;
    return database;
  } catch (error) {
    database.exec("ROLLBACK");
    database.close();
    throw error;
  }
}

function transaction<T>(operation: () => T): T {
  const database = db();
  database.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    database.exec("COMMIT");
    return result;
  } catch (error) {
    database.exec("ROLLBACK");
    throw error;
  }
}

function unpack<T>(row: Record<string, unknown>): T {
  const { details, ...columns } = row;
  return { ...JSON.parse(details as string), ...columns } as T;
}

function readWardrobe(): Wardrobe {
  const database = db();
  return {
    categories: database.prepare("SELECT * FROM categories ORDER BY rowid").all() as Category[],
    garments: database.prepare("SELECT id, createdAt, categoryId, details, imageVersion FROM garments ORDER BY createdAt DESC, rowid DESC").all().map(unpack<Garment>),
    outfits: database.prepare("SELECT * FROM outfits ORDER BY createdAt DESC, rowid DESC").all().map(unpack<Outfit>),
  };
}

export function closeStore() {
  connection?.close();
  connection = undefined;
}

export function wardrobe() { return transaction(readWardrobe); }

export function getImage(id: string) {
  return db().prepare("SELECT image, mime, imageVersion FROM garments WHERE id = ?").get(id) as
    Pick<StoredGarment, "image" | "mime" | "imageVersion"> | undefined;
}

export function addCategory(name: string) {
  return transaction(() => {
    const categories = db().prepare("SELECT name FROM categories").all() as { name: string }[];
    if (categories.some(category => category.name.toLowerCase() === name.toLowerCase())) {
      throw new InputError("That category already exists.", 409);
    }
    db().prepare("INSERT INTO categories VALUES (?, ?)").run(randomUUID(), name);
  });
}

function insertGarment(garment: StoredGarment) {
  const { id, createdAt, categoryId, imageVersion, mime, image, ...details } = garment;
  db().prepare("INSERT INTO garments VALUES (?, ?, ?, ?, ?, ?, ?)").run(id, createdAt, categoryId, JSON.stringify(details), imageVersion, mime, image);
}

export function saveGarment(id: string | undefined, data: GarmentDetails, image?: Uint8Array) {
  const mime = image && imageType(image);
  return transaction(() => {
    if (!db().prepare("SELECT id FROM categories WHERE id = ?").get(data.categoryId)) {
      throw new InputError("Choose an existing category.");
    }
    if (!id) {
      if (!image || !mime) throw new InputError("Upload a garment image.");
      insertGarment({ ...data, id: randomUUID(), createdAt: new Date().toISOString(), imageVersion: randomUUID(), image, mime });
      return;
    }
    const { categoryId, ...details } = data;
    const result = db().prepare("UPDATE garments SET categoryId = ?, details = ? WHERE id = ?").run(categoryId, JSON.stringify(details), id);
    if (!result.changes) throw new InputError("This garment no longer exists.", 404);
    if (image && mime) db().prepare("UPDATE garments SET imageVersion = ?, image = ?, mime = ? WHERE id = ?").run(randomUUID(), image, mime, id);
  });
}

export function favoriteGarment(id: string, favorite: boolean) {
  const result = db().prepare("UPDATE garments SET details = json_set(details, '$.favorite', json(?)) WHERE id = ?").run(JSON.stringify(favorite), id);
  if (!result.changes) throw new InputError("This garment no longer exists.", 404);
}

export function deleteGarment(id: string) {
  return transaction(() => {
    const database = db();
    if (!database.prepare("DELETE FROM garments WHERE id = ?").run(id).changes) throw new InputError("This garment no longer exists.", 404);
    database.prepare(`
      UPDATE outfits SET details = json_set(details, '$.placements', json((
        SELECT json_group_array(json(value)) FROM json_each(outfits.details, '$.placements')
        WHERE json_extract(value, '$.garmentId') <> ?
      ))) WHERE EXISTS (
        SELECT 1 FROM json_each(outfits.details, '$.placements') WHERE json_extract(value, '$.garmentId') = ?
      )
    `).run(id, id);
  });
}

function insertOutfit(outfit: Outfit) {
  const { id, createdAt, ...details } = outfit;
  db().prepare("INSERT INTO outfits VALUES (?, ?, ?)").run(id, createdAt, JSON.stringify(details));
}

export function saveOutfit(id: string | undefined, details: OutfitDetails) {
  return transaction(() => {
    const exists = db().prepare("SELECT id FROM garments WHERE id = ?");
    if (details.placements.some(layer => !exists.get(layer.garmentId))) {
      throw new InputError("An outfit garment no longer exists.");
    }
    if (id) {
      if (!db().prepare("UPDATE outfits SET details = ? WHERE id = ?").run(JSON.stringify(details), id).changes) {
        throw new InputError("This outfit no longer exists.", 404);
      }
    } else insertOutfit({ ...details, id: randomUUID(), createdAt: new Date().toISOString() });
  });
}

export function deleteOutfit(id: string) {
  if (!db().prepare("DELETE FROM outfits WHERE id = ?").run(id).changes) throw new InputError("This outfit no longer exists.", 404);
}

export function exportBackup() {
  return transaction(() => {
    const data = readWardrobe();
    return {
      format: "forma-wardrobe", version: 1,
      ...data,
      garments: data.garments.map(garment => ({
        ...garment, image: Buffer.from(getImage(garment.id)!.image).toString("base64"),
      })),
    };
  });
}

export function restoreBackup(input: unknown) {
  const backup = record(input);
  if (backup.format !== "forma-wardrobe" || backup.version !== 1) throw new InputError("Unsupported wardrobe backup format.");
  const categories = list(backup.categories, "categories").map(entry => {
    const category = record(entry);
    return { id: identifier(category.id), name: field(category.name, "Category name", 60, true) };
  });
  const categoryIds = new Set(categories.map(category => category.id));
  if (!categories.length || categoryIds.size !== categories.length ||
      new Set(categories.map(category => category.name.toLowerCase())).size !== categories.length) {
    throw new InputError("The backup has missing or duplicate categories.");
  }
  const garments = list(backup.garments, "garments").map(entry => {
    const garment = record(entry);
    const details = garmentDetails(garment);
    if (!categoryIds.has(details.categoryId)) throw new InputError("The backup references a missing category.");
    const encoded = garment.image;
    if (typeof encoded !== "string" || encoded.length > Math.ceil(maxImageSize / 3) * 4) {
      throw new InputError("The backup contains an invalid image.");
    }
    const image = Buffer.from(encoded, "base64");
    if (image.toString("base64") !== encoded) throw new InputError("The backup contains an invalid image.");
    return { ...details, id: identifier(garment.id), createdAt: date(garment.createdAt), imageVersion: randomUUID(), image, mime: imageType(image) };
  });
  const garmentIds = new Set(garments.map(garment => garment.id));
  const outfits = list(backup.outfits, "outfits").map(entry => {
    const outfit = record(entry);
    const details = outfitDetails(outfit, true);
    if (details.placements.some(layer => !garmentIds.has(layer.garmentId))) throw new InputError("The backup references a missing garment.");
    return { ...details, id: identifier(outfit.id), createdAt: date(outfit.createdAt) };
  });
  if (garmentIds.size !== garments.length || new Set(outfits.map(outfit => outfit.id)).size !== outfits.length) {
    throw new InputError("The backup contains duplicate records.");
  }
  transaction(() => {
    db().exec("DELETE FROM outfits; DELETE FROM garments; DELETE FROM categories;");
    const insert = db().prepare("INSERT INTO categories VALUES (?, ?)");
    for (const category of categories) insert.run(category.id, category.name);
    for (const garment of garments.slice().reverse()) insertGarment(garment);
    for (const outfit of outfits.slice().reverse()) insertOutfit(outfit);
  });
}



