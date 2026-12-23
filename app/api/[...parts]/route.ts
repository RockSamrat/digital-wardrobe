import * as store from "../../../lib/store.ts";
import { maxImageSize } from "../../../lib/model.ts";
import { field, garmentDetails, identifier, InputError, outfitDetails, record } from "../../../lib/validation.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ parts: string[] }> };

async function handle(request: Request, context: Context) {
  try {
    const { parts } = await context.params;
    const [resource, id] = parts;
    const method = request.method;
    if (parts.length > 2) throw new InputError("Unknown endpoint.", 404);
    if (method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
      throw new InputError("Open the wardrobe directly to make changes.", 403);
    }
    if (method === "GET" && !id && resource === "wardrobe") return Response.json(store.wardrobe());
    if (method === "GET" && !id && resource === "backup") {
      return Response.json(store.exportBackup(), {
        headers: { "Content-Disposition": `attachment; filename="vestis-wardrobe-${new Date().toISOString().slice(0, 10)}.json"`, "Cache-Control": "no-store" },
      });
    }
    if (method === "GET" && resource === "images" && id) {
      const image = store.getImage(identifier(id));
      if (!image) throw new InputError("Image not found.", 404);
      return new Response(new Uint8Array(image.image), {
        headers: { "Content-Type": image.mime, "X-Content-Type-Options": "nosniff", "Cache-Control": "no-cache", ETag: `"${image.imageVersion}"` },
      });
    }
    if (resource === "categories" && method === "POST" && !id) {
      store.addCategory(field(record(await request.json()).name, "Category name", 60, true));
    } else if (resource === "backup" && method === "POST" && !id) {
      store.restoreBackup(await request.json());
    } else if (resource === "garments" && ((method === "POST" && !id) || (method === "PUT" && id))) {
      const data = await request.formData();
      const image = data.get("image");
      if (image !== null && (!(image instanceof File) || image.size > maxImageSize)) throw new InputError("Images must be 20 MB or smaller.");
      const details = garmentDetails(JSON.parse(String(data.get("details"))));
      store.saveGarment(id && identifier(id), details, image ? new Uint8Array(await image.arrayBuffer()) : undefined);
    } else if (resource === "garments" && id && method === "PATCH") {
      const { favorite } = record(await request.json());
      if (typeof favorite !== "boolean") throw new InputError("Invalid favorite setting.");
      store.favoriteGarment(identifier(id), favorite);
    } else if (resource === "garments" && id && method === "DELETE") {
      store.deleteGarment(identifier(id));
    } else if (resource === "outfits" && ((method === "POST" && !id) || (method === "PUT" && id))) {
      store.saveOutfit(id && identifier(id), outfitDetails(await request.json()));
    } else if (resource === "outfits" && id && method === "DELETE") {
      store.deleteOutfit(identifier(id));
    } else throw new InputError("Unknown endpoint.", 404);
    return Response.json(store.wardrobe());
  } catch (error) {
    if (error instanceof InputError) return Response.json({ error: error.message }, { status: error.status });
    if (error instanceof SyntaxError || (error instanceof TypeError && /formdata/i.test(error.message))) {
      return Response.json({ error: "The submitted data could not be read." }, { status: 400 });
    }
    console.error(error);
    return Response.json({ error: "The wardrobe could not complete this request. Try again." }, { status: 500 });
  }
}

export { handle as GET, handle as POST, handle as PUT, handle as PATCH, handle as DELETE };

