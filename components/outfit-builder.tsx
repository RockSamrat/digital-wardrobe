"use client";

import { useRef, useState, type PointerEvent } from "react";
import { ArrowDown, ArrowLeft, ArrowUp, Layers3, MoveDiagonal2, Plus, Save, Search, X } from "lucide-react";
import { emptyOutfit, type Garment, type Outfit, type OutfitDetails, type Placement, type Wardrobe } from "@/lib/model";
import { Empty, errorMessage, GarmentImage, Heading, SeasonPicker, type Mutate } from "./ui";

const limit = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));

function bounded(layer: Placement, aspect: number): Placement {
  const halfWidth = layer.size / 2;
  const halfHeight = halfWidth * aspect;
  return { ...layer, x: limit(layer.x, halfWidth, 100 - halfWidth), y: limit(layer.y, halfHeight, 100 - halfHeight) };
}

export function OutfitPreview({ outfit, garments }: { outfit: Outfit; garments: Garment[] }) {
  const lookup = new Map(garments.map(garment => [garment.id, garment]));
  return <div className="canvas preview">
    {outfit.placements.length ? outfit.placements.map(layer => {
      const garment = lookup.get(layer.garmentId);
      return garment && <div className="canvas-layer" key={layer.id} style={{ left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.size}%` }}>
        <GarmentImage garment={garment} />
      </div>;
    }) : <Layers3 size={35} strokeWidth={1.2} className="muted" />}
  </div>;
}

export default function OutfitBuilder({ data, outfit, mutate, finish, cancel, addClothing }: {
  data: Wardrobe; outfit?: Outfit; mutate: Mutate; finish: () => void; cancel: () => void; addClothing: () => void;
}) {
  const [draft, setDraft] = useState<OutfitDetails>(outfit ?? emptyOutfit);
  const [selected, setSelected] = useState("");
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointer: number; clientX: number; clientY: number; width: number; height: number;
    layer: Placement; resize: boolean;
  } | null>(null);
  const lookup = new Map(data.garments.map(garment => [garment.id, garment]));
  const visible = data.garments.filter(garment => garment.name.toLowerCase().includes(query.trim().toLowerCase()));
  const layer = draft.placements.find(entry => entry.id === selected);

  function changeLayer(id: string, change: (entry: Placement) => Placement) {
    setDraft(current => ({ ...current, placements: current.placements.map(entry => entry.id === id ? change(entry) : entry) }));
  }

  function add(garment: Garment, x?: number, y?: number) {
    if (draft.placements.length >= 100) return setError("An outfit can contain up to 100 layers.");
    const offset = draft.placements.length % 6 * 4;
    const entry = bounded({ id: crypto.randomUUID(), garmentId: garment.id, x: x ?? 34 + offset, y: y ?? 34 + offset, size: 35 }, 0.8);
    setDraft(current => ({ ...current, placements: [...current.placements, entry] }));
    setSelected(entry.id);
    setError("");
  }

  function start(event: PointerEvent<HTMLElement>, entry: Placement, resize: boolean) {
    if (event.button !== 0 || !canvas.current) return;
    event.stopPropagation();
    const bounds = canvas.current.getBoundingClientRect();
    gesture.current = { pointer: event.pointerId, clientX: event.clientX, clientY: event.clientY, width: bounds.width, height: bounds.height, layer: entry, resize };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelected(entry.id);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const movement = gesture.current;
    if (!movement || movement.pointer !== event.pointerId) return;
    const { layer, width, height, resize } = movement;
    const dx = (event.clientX - movement.clientX) / width * 100;
    const dy = (event.clientY - movement.clientY) / height * 100;
    changeLayer(layer.id, () => bounded(resize
      ? { ...layer, size: limit(layer.size + dx + dy, 12, 90) }
      : { ...layer, x: layer.x + dx, y: layer.y + dy }, width / height));
  }

  function reorder(direction: number) {
    setDraft(current => {
      const placements = [...current.placements];
      const from = placements.findIndex(entry => entry.id === selected);
      const to = from + direction;
      if (from < 0 || to < 0 || to >= placements.length) return current;
      [placements[from], placements[to]] = [placements[to], placements[from]];
      return { ...current, placements };
    });
  }

  return <>
    <Heading label="Outfit studio" title={outfit ? "Edit outfit" : "Outfit Builder"} description="Arrange pieces from your wardrobe on a blank canvas."
      action={outfit && <button className="button" type="button" onClick={cancel}><ArrowLeft size={16} /> Saved outfits</button>} />
    <form onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError("");
      try {
        await mutate(outfit ? `outfits/${outfit.id}` : "outfits", outfit ? "PUT" : "POST", draft, "Outfit saved.");
        finish();
      } catch (error) { setError(errorMessage(error)); }
      finally { setBusy(false); }
    }}>
      <div className="studio">
        <section className="panel studio-library">
          <h2>Wardrobe pieces</h2>
          <div className="search"><Search size={16} /><input aria-label="Find a garment" placeholder="Find a garment" value={query} onChange={event => setQuery(event.target.value)} /></div>
          {!data.garments.length ? <div className="library-empty"><p className="muted">Add clothing to start composing an outfit.</p>
            <button className="button" type="button" onClick={addClothing}><Plus size={16} /> Add clothing</button></div>
            : !visible.length ? <p className="muted library-empty">No garments match your search.</p>
            : <div className="library-list">{visible.map(garment => <button type="button" key={garment.id} className="library-item" onClick={() => add(garment)}
              draggable onDragStart={event => { event.dataTransfer.setData("application/x-forma-garment", garment.id); event.dataTransfer.effectAllowed = "copy"; }}>
              <GarmentImage garment={garment} alt="" /><span>{garment.name}</span><Plus size={15} aria-hidden="true" />
            </button>)}</div>}
        </section>
        <section className="canvas-column" aria-label="Outfit canvas">
          <div className="canvas" ref={canvas} onPointerDown={event => { if (event.target === event.currentTarget) setSelected(""); }}
            onDragOver={event => { if (event.dataTransfer.types.includes("application/x-forma-garment")) event.preventDefault(); }}
            onDrop={event => {
              event.preventDefault();
              const garment = lookup.get(event.dataTransfer.getData("application/x-forma-garment"));
              const bounds = event.currentTarget.getBoundingClientRect();
              if (garment) add(garment, (event.clientX - bounds.left) / bounds.width * 100, (event.clientY - bounds.top) / bounds.height * 100);
            }}>
            {!draft.placements.length && <div className="canvas-hint"><Empty compact icon={Layers3} title="Blank canvas">Select or drag pieces from the wardrobe panel.</Empty></div>}
            {draft.placements.map((entry, index) => {
              const garment = lookup.get(entry.garmentId);
              return garment && <div key={entry.id} className={`canvas-layer ${selected === entry.id ? "selected" : ""}`}
                style={{ left: `${entry.x}%`, top: `${entry.y}%`, width: `${entry.size}%` }}>
                <button type="button" className="move-layer" aria-label={`Move ${garment.name}, layer ${index + 1}`}
                  aria-pressed={selected === entry.id} onClick={() => setSelected(entry.id)}
                  onPointerDown={event => start(event, entry, false)} onPointerMove={move}
                  onLostPointerCapture={() => { gesture.current = null; }}
                  onKeyDown={event => {
                    const offsets: Record<string, [number, number]> = { ArrowUp: [0, -2], ArrowDown: [0, 2], ArrowLeft: [-2, 0], ArrowRight: [2, 0] };
                    const offset = offsets[event.key];
                    if (!offset) return;
                    event.preventDefault(); setSelected(entry.id);
                    changeLayer(entry.id, current => bounded({ ...current, x: current.x + offset[0], y: current.y + offset[1] }, 0.8));
                  }}>
                  <GarmentImage garment={garment} alt="" eager />
                </button>
                {selected === entry.id && <button type="button" className="resize-layer" aria-label="Drag to resize selected garment"
                  tabIndex={-1} onPointerDown={event => start(event, entry, true)} onPointerMove={move}
                  onLostPointerCapture={() => { gesture.current = null; }}><MoveDiagonal2 size={14} /></button>}
              </div>;
            })}
          </div>
          <div className="canvas-controls">
            <label>Size<input type="range" min="12" max="90" step="1" value={layer?.size ?? 35} disabled={!layer}
              onChange={event => changeLayer(selected, entry => bounded({ ...entry, size: Number(event.target.value) }, 0.8))} /></label>
            <div className="flex items-center gap-1">
              <button type="button" className="icon-button" title="Send backward" aria-label="Send backward" disabled={!layer || draft.placements[0]?.id === selected} onClick={() => reorder(-1)}><ArrowDown size={18} /></button>
              <button type="button" className="icon-button" title="Bring forward" aria-label="Bring forward" disabled={!layer || draft.placements.at(-1)?.id === selected} onClick={() => reorder(1)}><ArrowUp size={18} /></button>
              <button type="button" className="icon-button" title="Remove selected garment" aria-label="Remove selected garment" disabled={!layer} onClick={() => {
                setDraft(current => ({ ...current, placements: current.placements.filter(entry => entry.id !== selected) })); setSelected("");
              }}><X size={18} /></button>
            </div>
          </div>
        </section>
        <section className="panel studio-details">
          <h2>Outfit details</h2>
          <label>Outfit name<input required maxLength={100} placeholder="Name this outfit" value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
          <label>Occasion<input maxLength={100} placeholder="Optional" value={draft.occasion} onChange={event => setDraft({ ...draft, occasion: event.target.value })} /></label>
          {draft.placements.length > 0 && <label>Layer<select value={selected} onChange={event => setSelected(event.target.value)}>
            <option value="">Select a layer</option>
            {draft.placements.map((entry, index) => <option key={entry.id} value={entry.id}>
              {index + 1}. {lookup.get(entry.garmentId)?.name ?? "Unavailable garment"}
            </option>)}
          </select></label>}
          <SeasonPicker value={draft.seasons} onChange={value => setDraft({ ...draft, seasons: value })} />
          {error && <p className="error" role="alert">{error}</p>}
          <button className="button primary" disabled={busy || !draft.placements.length} type="submit"><Save size={16} /> {busy ? "Saving…" : "Save outfit"}</button>
        </section>
      </div>
    </form>
  </>;
}

