import { randomUUID } from "node:crypto";
import { maxImageSize } from "./model.ts";
import { date, field, garmentDetails, identifier, imageType, InputError, list, outfitDetails, record } from "./validation.ts";

export function parseBackup(input: unknown) {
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
  return { categories, garments, outfits };
}
