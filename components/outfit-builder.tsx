"use client";

import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { ArrowLeft, Layers3, Plus, RotateCw, Save, Search, SlidersHorizontal, Trash2 } from "lucide-react";
import { emptyOutfit, type Garment, type Outfit, type OutfitDetails, type Placement, type Wardrobe } from "@/lib/model";
import { OutfitLayers } from "./outfit-layers";
import { errorMessage, GarmentImage, Modal, SeasonPicker, type Mutate } from "./ui";

const limit = (value: number, min = 0, max = 100) => Math.min(max, Math.max(min, value));
const canvasAspect = 5 / 4;

function placementStyle(layer: Placement): CSSProperties {
  return {
    left: `${layer.x}%`, top: `${layer.y}%`, width: `${layer.size}%`,
    transform: `translate(-50%, -50%) rotate(${layer.rotation ?? 0}deg)`,
  };
}

function normalizeAngle(degrees: number) {
  const angle = degrees % 360;
  if (angle >= 180) return angle - 360;
  return angle < -180 ? angle + 360 : angle;
}

function bounded(layer: Placement, aspect: number): Placement {
  const halfWidth = layer.size / 2;
  const halfHeight = Math.min(50, halfWidth * aspect);
  return { ...layer, x: limit(layer.x, halfWidth, 100 - halfWidth), y: limit(layer.y, halfHeight, 100 - halfHeight) };
}

export function OutfitPreview({ outfit, garments }: { outfit: Outfit; garments: Garment[] }) {
  const lookup = new Map(garments.map(garment => [garment.id, garment]));
  return <div className="canvas preview" aria-hidden="true">
    {outfit.placements.length ? outfit.placements.map(layer => {
      const garment = lookup.get(layer.garmentId);
      return garment && <div className="canvas-layer" key={layer.id} style={placementStyle(layer)}>
        <GarmentImage garment={garment} alt="" />
      </div>;
    }) : <Layers3 size={35} strokeWidth={1.2} className="muted" />}
  </div>;
}

export default function OutfitBuilder({ data, outfit, mutate, finish, cancel, addClothing }: {
  data: Wardrobe; outfit?: Outfit; mutate: Mutate; finish: () => void; cancel: () => void; addClothing: () => void;
}) {
  const [draft, setDraft] = useState<OutfitDetails>(outfit ?? emptyOutfit);
  const [selected, setSelected] = useState("");
  const [angleText, setAngleText] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [showDetails, setShowDetails] = useState(false);
  const [busy, setBusy] = useState(false);
  const canvas = useRef<HTMLDivElement>(null);
  const gesture = useRef<{
    pointer: number; clientX: number; clientY: number; width: number; height: number;
    layer: Placement; mode: "move" | "resize" | "rotate"; centerX: number; centerY: number;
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
    const entry = bounded({ id: crypto.randomUUID(), garmentId: garment.id, x: x ?? 34 + offset, y: y ?? 34 + offset, size: 35 }, canvasAspect);
    setDraft(current => ({ ...current, placements: [...current.placements, entry] }));
    setSelected(entry.id);
    setError("");
  }

  function start(event: PointerEvent<HTMLElement>, entry: Placement, mode: "move" | "resize" | "rotate") {
    if (event.button !== 0 || !canvas.current || gesture.current) return;
    event.stopPropagation();
    const bounds = canvas.current.getBoundingClientRect();
    gesture.current = {
      pointer: event.pointerId, clientX: event.clientX, clientY: event.clientY,
      width: bounds.width, height: bounds.height, layer: entry, mode,
      centerX: bounds.left + bounds.width * entry.x / 100,
      centerY: bounds.top + bounds.height * entry.y / 100,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setSelected(entry.id);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const movement = gesture.current;
    if (!movement || movement.pointer !== event.pointerId) return;
    const { layer, width, height, mode, centerX, centerY } = movement;
    const rotation = layer.rotation ?? 0;
    if (mode === "rotate") {
      const x = event.clientX - centerX;
      const y = event.clientY - centerY;
      if (Math.hypot(x, y) < 4) return;
      const initial = Math.atan2(movement.clientY - centerY, movement.clientX - centerX);
      const delta = (Math.atan2(y, x) - initial) * 180 / Math.PI;
      changeLayer(layer.id, entry => ({ ...entry, rotation: normalizeAngle(rotation + Math.round(delta)) }));
      return;
    }

    const dx = event.clientX - movement.clientX;
    const dy = event.clientY - movement.clientY;
    if (mode === "resize") {
      const radians = rotation * Math.PI / 180;
      const cornerX = Math.cos(radians) - Math.sin(radians);
      const cornerY = Math.sin(radians) + Math.cos(radians);
      const size = limit(layer.size + (dx * cornerX + dy * cornerY) / width * 100, 12, 90);
      changeLayer(layer.id, entry => bounded({ ...entry, size }, width / height));
    } else {
      changeLayer(layer.id, entry => bounded({ ...entry, x: layer.x + dx / width * 100, y: layer.y + dy / height * 100 }, width / height));
    }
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

  function moveLayerBefore(id: string, beforeId: string) {
    setDraft(current => {
      const frontFirst = current.placements.slice().reverse();
      const from = frontFirst.findIndex(entry => entry.id === id);
      const before = beforeId ? frontFirst.findIndex(entry => entry.id === beforeId) : frontFirst.length;
      if (from < 0 || before < 0 || from === before || from + 1 === before) return current;
      const [entry] = frontFirst.splice(from, 1);
      frontFirst.splice(before - Number(from < before), 0, entry);
      return { ...current, placements: frontFirst.reverse() };
    });
  }

  return (
    <form className="outfit-editor" onSubmit={async event => {
      event.preventDefault();
      if (busy) return;
      setBusy(true); setError("");
      try {
        await mutate(outfit ? `outfits/${outfit.id}` : "outfits", outfit ? "PUT" : "POST", draft, "Outfit saved.");
        finish();
      } catch (error) { setError(errorMessage(error)); }
      finally { setBusy(false); }
    }}>
      <header className="editor-header">
        <h1 className="sr-only">{outfit ? "Edit outfit" : "Build outfit"}</h1>
        <button className="icon-button" type="button" onClick={cancel} title="Back to outfits" aria-label="Back to outfits"><ArrowLeft size={19} aria-hidden="true" /></button>
        <input className="editor-name" aria-label="Outfit name" required maxLength={100} placeholder="Untitled outfit" value={draft.name}
          onChange={event => setDraft(current => ({ ...current, name: event.target.value }))} />
        <button className="icon-button" type="button" onClick={() => setShowDetails(true)} title="Outfit details" aria-label="Outfit details"><SlidersHorizontal size={18} aria-hidden="true" /></button>
        <button className="button primary editor-save" disabled={busy || !draft.placements.length} type="submit"><Save size={16} aria-hidden="true" /> {busy ? "Saving\u2026" : "Save outfit"}</button>
      </header>
      {error && <p className="error editor-error" role="alert">{error}</p>}
      <div className="studio">
        <section className="panel studio-library">
          <h2>Wardrobe pieces</h2>
          <div className="search"><Search size={16} aria-hidden="true" /><input type="search" aria-label="Find a garment" placeholder="Find a garment" value={query} onChange={event => setQuery(event.target.value)} /></div>
          {!data.garments.length ? <div className="library-empty"><p className="muted">No wardrobe pieces yet.</p>
            <button className="button" type="button" onClick={addClothing}><Plus size={16} /> Add clothing</button></div>
            : !visible.length ? <p className="muted library-empty">No garments match your search.</p>
            : <div className="library-list">{visible.map(garment => <button type="button" key={garment.id} className="library-item" onClick={() => add(garment)}
              draggable onDragStart={event => { event.dataTransfer.setData("application/x-forma-garment", garment.id); event.dataTransfer.effectAllowed = "copy"; }}>
              <GarmentImage garment={garment} alt="" /><span>{garment.name}</span><Plus size={15} aria-hidden="true" />
            </button>)}</div>}
        </section>
        <section className="canvas-column" aria-label="Outfit canvas">
          <div className="canvas-controls" role="group" aria-label="Canvas tools">
            <label className="layer-size">Size<input type="range" min="12" max="90" step="1" value={layer?.size ?? 35} disabled={!layer}
              onChange={event => changeLayer(selected, entry => bounded({ ...entry, size: Number(event.target.value) }, canvasAspect))} /></label>
            <label className="layer-angle">Rotation<input type="text" inputMode="decimal" aria-label="Rotation in degrees" disabled={!layer}
              value={angleText ?? String(layer?.rotation ?? 0)} onBlur={() => setAngleText(null)}
              onChange={event => {
                const value = event.target.value;
                setAngleText(value);
                const degrees = Number(value);
                if (value.trim() && Number.isFinite(degrees)) {
                  changeLayer(selected, entry => ({ ...entry, rotation: normalizeAngle(degrees) }));
                }
              }}
              onKeyDown={event => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  setAngleText(null);
                  event.currentTarget.blur();
                }
              }} /><span aria-hidden="true">&deg;</span></label>
            <div className="layer-actions">
              <button type="button" className="icon-button" title="Remove selected garment" aria-label="Remove selected garment" disabled={!layer} onClick={() => {
                setDraft(current => ({ ...current, placements: current.placements.filter(entry => entry.id !== selected) }));
                setSelected("");
              }}><Trash2 size={16} aria-hidden="true" /></button>
            </div>
          </div>
          <div className="editor-workspace">
            <div className="canvas" ref={canvas} onPointerDown={event => { if (event.target === event.currentTarget) setSelected(""); }}
              onDragOver={event => { if (event.dataTransfer.types.includes("application/x-forma-garment")) event.preventDefault(); }}
              onDrop={event => {
                event.preventDefault();
                const garment = lookup.get(event.dataTransfer.getData("application/x-forma-garment"));
                const bounds = event.currentTarget.getBoundingClientRect();
                if (garment) add(garment, (event.clientX - bounds.left) / bounds.width * 100, (event.clientY - bounds.top) / bounds.height * 100);
              }}>
              {!draft.placements.length && <div className="canvas-hint"><Layers3 size={29} strokeWidth={1.3} aria-hidden="true" /><p>Add pieces to the canvas</p></div>}
              {draft.placements.map((entry, index) => {
                const garment = lookup.get(entry.garmentId);
                return garment && <div key={entry.id} className={`canvas-layer ${selected === entry.id ? "selected" : ""}`}
                  style={placementStyle(entry)}>
                  <button type="button" className="move-layer" aria-label={`Move ${garment.name}, layer ${index + 1}`}
                    aria-pressed={selected === entry.id} onClick={() => setSelected(entry.id)}
                    onPointerDown={event => start(event, entry, "move")} onPointerMove={move}
                    onLostPointerCapture={() => { gesture.current = null; }}
                    onKeyDown={event => {
                      const offsets: Record<string, [number, number]> = { ArrowUp: [0, -2], ArrowDown: [0, 2], ArrowLeft: [-2, 0], ArrowRight: [2, 0] };
                      const offset = offsets[event.key];
                      if (!offset) return;
                      event.preventDefault(); setSelected(entry.id);
                      changeLayer(entry.id, current => bounded({ ...current, x: current.x + offset[0], y: current.y + offset[1] }, canvasAspect));
                    }}>
                    <GarmentImage garment={garment} alt="" eager />
                  </button>
                  {selected === entry.id && <>
                    <button type="button" className="resize-layer" aria-label="Drag to resize selected garment"
                      tabIndex={-1} onPointerDown={event => start(event, entry, "resize")} onPointerMove={move}
                      onLostPointerCapture={() => { gesture.current = null; }} />
                    <button type="button" className="rotate-layer" aria-label="Drag to rotate selected garment"
                      title="Drag to rotate" tabIndex={-1} onPointerDown={event => start(event, entry, "rotate")}
                      onPointerMove={move} onLostPointerCapture={() => { gesture.current = null; }}><RotateCw size={14} aria-hidden="true" /></button>
                  </>}
                </div>;
              })}
            </div>
          </div>
        </section>
        <OutfitLayers placements={draft.placements} garments={lookup} selected={selected} select={setSelected} move={moveLayerBefore} step={reorder} />
      </div>
      {showDetails && <Modal title="Outfit details" close={() => setShowDetails(false)}>
        <div className="dialog-body" onKeyDown={event => {
          if (event.key === "Enter" && event.target instanceof HTMLInputElement) event.preventDefault();
        }}>
          <label>Occasion<input maxLength={100} placeholder="Optional" value={draft.occasion}
            onChange={event => setDraft(current => ({ ...current, occasion: event.target.value }))} /></label>
          <SeasonPicker value={draft.seasons} onChange={value => setDraft(current => ({ ...current, seasons: value }))} />
          <div className="dialog-actions"><button type="button" className="button primary" onClick={() => setShowDetails(false)}>Done</button></div>
        </div>
      </Modal>}
    </form>
  );
}
