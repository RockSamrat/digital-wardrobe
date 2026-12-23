import { useEffect, useRef, useState, type PointerEvent } from "react";
import { ArrowDown, ArrowUp, GripVertical } from "lucide-react";
import type { Garment, Placement } from "@/lib/model";
import { GarmentImage } from "./ui";

function insertionPoint(list: HTMLOListElement, dragged: string, y: number) {
  for (const row of list.children as HTMLCollectionOf<HTMLElement>) {
    const id = row.dataset.layerId;
    if (id && id !== dragged) {
      const bounds = row.getBoundingClientRect();
      if (y < bounds.top + bounds.height / 2) return id;
    }
  }
  return "";
}

export function OutfitLayers({ placements, garments, selected, select, move, step }: {
  placements: Placement[];
  garments: Map<string, Garment>;
  selected: string;
  select: (id: string) => void;
  move: (id: string, beforeId: string) => void;
  step: (direction: number) => void;
}) {
  const list = useRef<HTMLOListElement>(null);
  const drag = useRef<{ id: string; pointer: number; y: number; frame: number } | null>(null);
  const [dragged, setDragged] = useState("");
  const [beforeId, setBeforeId] = useState("");
  const frontFirst = placements.slice().reverse();

  useEffect(() => () => {
    if (drag.current) cancelAnimationFrame(drag.current.frame);
  }, []);

  function track() {
    const active = drag.current;
    const node = list.current;
    if (!active || !node) return;
    const bounds = node.getBoundingClientRect();
    const edge = Math.min(34, bounds.height / 4);
    const y = active.y - bounds.top;
    if (y < edge) node.scrollTop -= Math.min(12, (edge - y) / 3);
    if (y > bounds.height - edge) node.scrollTop += Math.min(12, (y - bounds.height + edge) / 3);
    setBeforeId(insertionPoint(node, active.id, active.y));
    active.frame = requestAnimationFrame(track);
  }

  function start(event: PointerEvent<HTMLSpanElement>, id: string) {
    const node = list.current;
    if (!node || drag.current || placements.length < 2 || event.button !== 0) return;
    event.preventDefault();
    node.setPointerCapture(event.pointerId);
    select(id);
    drag.current = { id, pointer: event.pointerId, y: event.clientY, frame: 0 };
    setBeforeId(insertionPoint(node, id, event.clientY));
    setDragged(id);
    drag.current.frame = requestAnimationFrame(track);
  }

  function stop(event: PointerEvent<HTMLOListElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    cancelAnimationFrame(active.frame);
    drag.current = null;
    setDragged("");
    if (event.type !== "pointerup") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left - 20 || event.clientX > bounds.right + 20 ||
        event.clientY < bounds.top - 24 || event.clientY > bounds.bottom + 24) return;
    move(active.id, insertionPoint(event.currentTarget, active.id, event.clientY));
  }

  return <section className="panel studio-layers" aria-labelledby="outfit-layers-title">
    <div className="layers-header">
      <h2 id="outfit-layers-title">Layers</h2>
      <div className="layer-actions">
        <button type="button" className="icon-button" title="Bring forward" aria-label="Bring forward"
          disabled={!selected || frontFirst[0]?.id === selected} onClick={() => step(1)}><ArrowUp size={17} aria-hidden="true" /></button>
        <button type="button" className="icon-button" title="Send backward" aria-label="Send backward"
          disabled={!selected || frontFirst.at(-1)?.id === selected} onClick={() => step(-1)}><ArrowDown size={17} aria-hidden="true" /></button>
      </div>
    </div>
    {placements.length ? <ol className="layer-list" aria-label="Layers, front to back" ref={list}
      onPointerMove={event => {
        if (drag.current?.pointer === event.pointerId) drag.current.y = event.clientY;
      }}
      onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>
      {frontFirst.map((entry, index) => {
        const garment = garments.get(entry.garmentId);
        return <li key={entry.id} className="layer-row" data-layer-id={entry.id} data-dragging={dragged === entry.id}
          data-drop-before={Boolean(dragged && beforeId === entry.id)}
          data-drop-after={Boolean(dragged && !beforeId && index === frontFirst.length - 1)}>
          <button type="button" className="layer-select" aria-pressed={selected === entry.id}
            onClick={() => select(entry.id)}>
            {garment && <GarmentImage garment={garment} alt="" />}
            <span>{garment?.name ?? "Unavailable garment"}</span>
          </button>
          {frontFirst.length > 1 && <span className="layer-grip" onPointerDown={event => start(event, entry.id)} aria-hidden="true">
            <GripVertical size={17} />
          </span>}
        </li>;
      })}
    </ol> : <p className="muted">No layers yet</p>}
  </section>;
}
