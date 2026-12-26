import * as local from "../../../lib/store.ts";
import * as cloud from "../../../lib/supabase-store.ts";
import { maxImageSize, uploadChunkSize } from "../../../lib/model.ts";
import { field, garmentDetails, identifier, InputError, outfitDetails, record } from "../../../lib/validation.ts";
import { createPreview } from "../../../lib/image-preview.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ parts: string[] }> };

function stream(bytes: Uint8Array) {
  let offset = 0;
  return new ReadableStream<Uint8Array>({ pull(controller) {
    if (offset >= bytes.length) return controller.close();
    controller.enqueue(bytes.subarray(offset, offset += 64 * 1024));
  } });
}

async function handle(request: Request, context: Context) {
  try {
    const remote = Boolean(process.env.SUPABASE_DB_URL);
    if (!remote && process.env.VERCEL) throw new InputError("Set SUPABASE_DB_URL in the deployment settings.", 503);
    const store = remote ? cloud : local;
    const headers = { "Cache-Control": "private, no-store", "X-Vestis-Storage": remote ? "cloud" : "local" };
    const { parts } = await context.params;
    const [resource, id] = parts;
    const method = request.method;
    if (parts.length > 2) throw new InputError("Unknown endpoint.", 404);
    if (method !== "GET" && request.headers.get("sec-fetch-site") === "cross-site") {
      throw new InputError("Open the wardrobe directly to make changes.", 403);
    }
    if (method === "GET" && !id && resource === "wardrobe") return Response.json(await store.wardrobe(), { headers });
    if (method === "GET" && !id && resource === "backup") {
      const backup = await store.exportBackup();
      return new Response(stream(new TextEncoder().encode(JSON.stringify(backup))), {
        headers: { ...headers, "Content-Type": "application/json", "Content-Disposition": `attachment; filename="vestis-wardrobe-${new Date().toISOString().slice(0, 10)}.json"` },
      });
    }
    if (method === "GET" && resource === "images" && id) {
      const query = new URL(request.url).searchParams;
      const preview = query.get("preview") === "1";
      const image = remote && preview ? await cloud.getPreview(identifier(id)) : await store.getImage(identifier(id));
      if (!image) throw new InputError("Image not found.", 404);
      const converted = !remote && preview ? await createPreview(image.image) : null;
      const bytes = new Uint8Array(converted ?? image.image);
      const mime = converted ? "image/webp" : image.mime;
      const versioned = query.get("v") === image.imageVersion;
      const etag = `"${image.imageVersion}${preview ? '-preview-v1' : ''}"`;
      const cache = versioned && preview ? "public, max-age=604800, s-maxage=604800, immutable" : "private, no-cache";
      const imageHeaders = { "Content-Type": mime, "X-Content-Type-Options": "nosniff", "Cache-Control": cache, ETag: etag };
      if (request.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: imageHeaders });
      return new Response(preview && bytes.length <= 4 * 1024 * 1024 ? bytes : stream(bytes), {
        headers: imageHeaders,
      });
    }
    if (remote && resource === "uploads" && id && method === "PUT") {
      const bytes = new Uint8Array(await request.arrayBuffer());
      if (bytes.length > uploadChunkSize) throw new InputError("The upload chunk is too large.");
      await cloud.uploadChunk(identifier(id), Number(request.headers.get("x-upload-part")), Number(request.headers.get("x-upload-total")), bytes);
      return Response.json({ uploaded: true }, { headers });
    }
    if (resource === "categories" && method === "POST" && !id) {
      await store.addCategory(field(record(await request.json()).name, "Category name", 60, true));
    } else if (resource === "backup" && method === "POST" && !id) {
      const upload = request.headers.get("x-vestis-upload");
      const backup = remote && upload ? JSON.parse((await cloud.consumeUpload(identifier(upload), 512 * 1024 * 1024)).toString("utf8")) : await request.json();
      await store.restoreBackup(backup);
    } else if (resource === "garments" && ((method === "POST" && !id) || (method === "PUT" && id))) {
      const data = await request.formData();
      const image = data.get("image");
      if (image !== null && (!(image instanceof File) || image.size > maxImageSize)) throw new InputError("Images must be 20 MB or smaller.");
      const details = garmentDetails(JSON.parse(String(data.get("details"))));
      const upload = data.get("imageUpload");
      const bytes = remote && upload ? await cloud.consumeUpload(identifier(upload), maxImageSize) : image ? new Uint8Array(await image.arrayBuffer()) : undefined;
      await store.saveGarment(id && identifier(id), details, bytes);
    } else if (resource === "garments" && id && method === "PATCH") {
      const { favorite } = record(await request.json());
      if (typeof favorite !== "boolean") throw new InputError("Invalid favorite setting.");
      await store.favoriteGarment(identifier(id), favorite);
    } else if (resource === "garments" && id && method === "DELETE") {
      await store.deleteGarment(identifier(id));
    } else if (resource === "outfits" && ((method === "POST" && !id) || (method === "PUT" && id))) {
      await store.saveOutfit(id && identifier(id), outfitDetails(await request.json()));
    } else if (resource === "outfits" && id && method === "DELETE") {
      await store.deleteOutfit(identifier(id));
    } else throw new InputError("Unknown endpoint.", 404);
    return Response.json(await store.wardrobe(), { headers });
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

