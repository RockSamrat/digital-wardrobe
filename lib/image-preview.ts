import sharp from "sharp";

export async function createPreview(image: Uint8Array) {
  try {
    return await sharp(image, { limitInputPixels: 40_000_000 })
      .autoOrient()
      .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 78, alphaQuality: 85 })
      .toBuffer();
  } catch {
    // Preserve access to supported originals even if a preview cannot be decoded.
    return null;
  }
}
