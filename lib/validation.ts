import type { GarmentDetails, OutfitDetails } from "./model.ts";
import { maxImageSize, seasons } from "./model.ts";

export class InputError extends Error {
  readonly status: number;
  constructor(message: string, status = 400) { super(message); this.status = status; }
}

function invalid(message: string): never { throw new InputError(message); }

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Invalid record.");
  return value as Record<string, unknown>;
}

export function list(value: unknown, label: string, max = Infinity): unknown[] {
  if (!Array.isArray(value) || value.length > max) invalid(`Invalid ${label}.`);
  return value;
}

export function field(value: unknown, label: string, max = 100, required = false): string {
  if (typeof value !== "string") invalid(`Invalid ${label}.`);
  const trimmed = value.trim();
  if (required && !trimmed) invalid(`${label} is required.`);
  if (trimmed.length > max) invalid(`${label} must be at most ${max} characters.`);
  return trimmed;
}

export function identifier(value: unknown): string {
  if (typeof value !== "string" || !/^[a-zA-Z0-9-]{1,64}$/.test(value)) invalid("Invalid identifier.");
  return value;
}

export function date(value: unknown): string {
  if (typeof value !== "string" || value.length !== 24 || Number.isNaN(Date.parse(value)) ||
      new Date(value).toISOString() !== value) invalid("Invalid creation date.");
  return value;
}

function seasonList(value: unknown) {
  return [...new Set(list(value, "seasons", 4).map((entry) => {
    const season = seasons.find((name) => name === entry);
    if (!season) invalid("Choose a supported season.");
    return season;
  }))];
}

export function garmentDetails(value: unknown): GarmentDetails {
  const data = record(value);
  if (typeof data.favorite !== "boolean") invalid("Invalid favorite setting.");
  return {
    name: field(data.name, "Clothing name", 100, true),
    categoryId: identifier(data.categoryId),
    subcategory: field(data.subcategory, "Subcategory"),
    primaryColor: field(data.primaryColor, "Primary color"),
    secondaryColor: field(data.secondaryColor, "Secondary color"),
    material: field(data.material, "Material"),
    brand: field(data.brand, "Brand"),
    seasons: seasonList(data.seasons),
    tags: [...new Set(list(data.tags, "style tags", 25).map(tag => field(tag, "Style tag", 40, true)))],
    notes: field(data.notes, "Notes", 3000),
    favorite: data.favorite,
  };
}

function numeric(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) {
    invalid("A garment is outside the supported canvas bounds.");
  }
  return value;
}

export function outfitDetails(value: unknown, allowEmpty = false): OutfitDetails {
  const data = record(value);
  const placements = list(data.placements, "outfit layers", 100).map((entry) => {
    const layer = record(entry);
    return {
      id: identifier(layer.id), garmentId: identifier(layer.garmentId),
      x: numeric(layer.x, 0, 100), y: numeric(layer.y, 0, 100), size: numeric(layer.size, 12, 90),
      ...(layer.rotation === undefined ? {} : { rotation: numeric(layer.rotation, -180, 180) }),
    };
  });
  if (!allowEmpty && !placements.length) invalid("Add at least one garment to the canvas.");
  if (new Set(placements.map(layer => layer.id)).size !== placements.length) invalid("Duplicate outfit layer.");
  return { name: field(data.name, "Outfit name", 100, true), occasion: field(data.occasion, "Occasion"), seasons: seasonList(data.seasons), placements };
}

export function imageType(bytes: Uint8Array): string {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.length > maxImageSize) invalid("Images must be 20 MB or smaller.");
  if (data.length >= 33 && data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
      data.toString("ascii", 12, 16) === "IHDR" && data.toString("ascii", data.length - 8, data.length - 4) === "IEND") return "image/png";
  if (data.length >= 20 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP" &&
      data.readUInt32LE(4) + 8 === data.length && ["VP8 ", "VP8L", "VP8X"].includes(data.toString("ascii", 12, 16))) return "image/webp";
  if (data.length >= 10 && data.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex")) &&
      data.subarray(-2).equals(Buffer.from("ffd9", "hex"))) return "image/jpeg";
  return invalid("Choose a valid PNG, WebP or JPEG image.");
}

