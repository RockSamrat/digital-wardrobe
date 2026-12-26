export const seasons = ["Spring", "Summer", "Autumn", "Winter"] as const;
export const maxImageSize = 20 * 1024 * 1024;
export const uploadChunkSize = 2 * 1024 * 1024;

export type Category = { id: string; name: string };
export type GarmentDetails = {
  name: string; categoryId: string; subcategory: string; primaryColor: string;
  secondaryColor: string; material: string; brand: string; seasons: string[];
  tags: string[]; notes: string; favorite: boolean;
};
export type Garment = GarmentDetails & { id: string; createdAt: string; imageVersion: string };
export type Placement = { id: string; garmentId: string; x: number; y: number; size: number; rotation?: number };
export type OutfitDetails = { name: string; occasion: string; seasons: string[]; placements: Placement[] };
export type Outfit = OutfitDetails & { id: string; createdAt: string };
export type Wardrobe = { categories: Category[]; garments: Garment[]; outfits: Outfit[] };

export function imageUrl(garment: Garment, preview = false) {
  return `/api/images/${garment.id}?v=${garment.imageVersion}${preview ? "&preview=1" : ""}`;
}

export const emptyGarment: GarmentDetails = {
  name: "", categoryId: "", subcategory: "", primaryColor: "", secondaryColor: "",
  material: "", brand: "", seasons: [], tags: [], notes: "", favorite: false,
};
export const emptyOutfit: OutfitDetails = { name: "", occasion: "", seasons: [], placements: [] };
