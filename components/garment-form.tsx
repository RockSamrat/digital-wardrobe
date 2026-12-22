"use client";

import { useEffect, useRef, useState } from "react";
import { Heart, Trash2, UploadCloud } from "lucide-react";
import { emptyGarment, imageUrl, maxImageSize, type Category, type Garment, type GarmentDetails } from "@/lib/model";
import { errorMessage, Modal, SeasonPicker, type Mutate } from "./ui";

export default function GarmentForm({ garment, categories, close, remove, mutate }: {
  garment?: Garment; categories: Category[]; close: () => void; remove: () => void; mutate: Mutate;
}) {
  const [details, setDetails] = useState<GarmentDetails>(() => garment ?? { ...emptyGarment, categoryId: categories[0]?.id ?? "" });
  const [tags, setTags] = useState(garment?.tags.join(", ") ?? "");
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [checking, setChecking] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const fileSelection = useRef(0);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function select(next?: File) {
    if (!next) return;
    const selection = ++fileSelection.current;
    setError("");
    setChecking(false);
    if (next.size > maxImageSize) return setError("Images must be 20 MB or smaller.");
    if (!["image/png", "image/webp", "image/jpeg"].includes(next.type) && !/\.(png|webp|jpe?g)$/i.test(next.name)) {
      return setError("Choose a PNG, WebP or JPEG image.");
    }
    setChecking(true);
    const url = URL.createObjectURL(next);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      if (fileSelection.current === selection) setFile(next);
    } catch {
      if (fileSelection.current === selection) setError("This image could not be opened.");
    } finally {
      URL.revokeObjectURL(url);
      if (fileSelection.current === selection) setChecking(false);
    }
  }

  function change<K extends keyof GarmentDetails>(key: K, value: GarmentDetails[K]) {
    setDetails(current => ({ ...current, [key]: value }));
  }

  const fields = [
    ["subcategory", "Subcategory"], ["primaryColor", "Primary color"], ["secondaryColor", "Secondary color"],
    ["material", "Material"], ["brand", "Brand (optional)"],
  ] as const;
  const src = preview || (garment && imageUrl(garment));
  return <Modal title={garment ? "Edit clothing" : "Add clothing"} close={() => { if (!busy) close(); }} wide>
    <form className="dialog-body" onSubmit={async event => {
      event.preventDefault();
      if (busy || checking) return;
      setError("");
      if (!file && !garment) return setError("Upload a garment image.");
      const body = new FormData();
      body.set("details", JSON.stringify({ ...details, tags: tags.split(",").map(tag => tag.trim()).filter(Boolean) }));
      if (file) body.set("image", file);
      setBusy(true);
      try {
        await mutate(garment ? `garments/${garment.id}` : "garments", garment ? "PUT" : "POST", body, garment ? "Clothing updated." : "Clothing added.");
        close();
      } catch (error) { setError(errorMessage(error)); }
      finally { setBusy(false); }
    }}>
      <div className="garment-form">
        <div>
          <input ref={input} hidden type="file" accept="image/png,image/webp,image/jpeg,.png,.webp,.jpeg,.jpg" onChange={event => {
            void select(event.target.files?.[0]); event.target.value = "";
          }} aria-label="Garment image" />
          <button className={`upload ${dragging ? "dragging" : ""}`} type="button" disabled={busy} onClick={() => input.current?.click()}
            onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
            onDrop={event => { event.preventDefault(); setDragging(false); if (!busy) void select(event.dataTransfer.files[0]); }}>
            {src ? <img src={src} alt="Garment preview" /> : <UploadCloud size={34} strokeWidth={1.2} />}
            <strong>{checking ? "Checking image…" : src ? "Replace image" : "Drop an image or browse"}</strong>
            <small>PNG, WebP or JPEG · Up to 20 MB</small>
          </button>
        </div>
        <div className="form-grid">
          <label className="full">Clothing name<input required maxLength={100} value={details.name} onChange={event => change("name", event.target.value)} /></label>
          <label>Category<select required value={details.categoryId} onChange={event => change("categoryId", event.target.value)}>
            <option value="" disabled>Choose a category</option>
            {categories.map(category => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select></label>
          {fields.map(([key, label]) => <label key={key}>{label}<input maxLength={100} value={details[key]} onChange={event => change(key, event.target.value)} /></label>)}
          <div className="full"><SeasonPicker value={details.seasons} onChange={value => change("seasons", value)} /></div>
          <label className="full">Style tags<input value={tags} maxLength={1050} onChange={event => setTags(event.target.value)} placeholder="Separate tags with commas" /></label>
          <label className="full">Personal notes<textarea rows={3} maxLength={3000} value={details.notes} onChange={event => change("notes", event.target.value)} /></label>
          <button type="button" className="button full justify-self-start" aria-pressed={details.favorite} onClick={() => change("favorite", !details.favorite)}>
            <Heart size={16} fill={details.favorite ? "currentColor" : "none"} /> Favorite
          </button>
        </div>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="dialog-actions">
        {garment && <button type="button" className="button text-danger mr-auto" disabled={busy} onClick={remove}><Trash2 size={16} /> Delete</button>}
        <button type="button" className="button" disabled={busy} onClick={close}>Cancel</button>
        <button type="submit" className="button primary" disabled={busy || checking}>{busy ? "Saving…" : garment ? "Save changes" : "Add clothing"}</button>
      </div>
    </form>
  </Modal>;
}
