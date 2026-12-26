"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { X, type LucideIcon } from "lucide-react";
import { imageUrl, seasons, uploadChunkSize, type Garment } from "@/lib/model";

export type Mutate = (path: string, method: string, body?: unknown, notice?: string) => Promise<void>;
export const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Something went wrong.";

let cloudStorage = false;

async function upload(file: File) {
  const id = crypto.randomUUID();
  const total = Math.ceil(file.size / uploadChunkSize);
  for (let part = 0; part < total; part++) {
    const response = await fetch(`/api/uploads/${id}`, {
      method: "PUT", headers: { "x-upload-part": String(part), "x-upload-total": String(total) },
      body: file.slice(part * uploadChunkSize, (part + 1) * uploadChunkSize),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.error || "The upload failed. Try again.");
    }
  }
  return id;
}

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  let uploadId: string | undefined;
  if (cloudStorage && body instanceof File && body.size > 3 * 1024 * 1024) {
    uploadId = await upload(body);
    body = undefined;
  } else if (cloudStorage && body instanceof FormData) {
    const image = body.get("image");
    if (image instanceof File && image.size > 3 * 1024 * 1024) {
      body.set("imageUpload", await upload(image));
      body.delete("image");
    }
  }
  const raw = body instanceof FormData || body instanceof File ? body : undefined;
  const response = await fetch(`/api/${path}`, {
    method, cache: "no-store",
    headers: uploadId ? { "x-vestis-upload": uploadId } : body === undefined || raw ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : raw ?? JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(data?.error || "The request could not be completed.");
  const storage = response.headers.get("X-Vestis-Storage");
  if (storage) cloudStorage = storage === "cloud";
  return data as T;
}

export function GarmentImage({ garment, className, alt, eager = false }: { garment: Garment; className?: string; alt?: string; eager?: boolean }) {
  return <img src={imageUrl(garment, true)} alt={alt ?? garment.name} className={className} loading={eager ? "eager" : "lazy"} decoding="async" draggable={false} />;
}

export function Empty({ icon: Icon, title, children, action, compact = false }: {
  icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode; compact?: boolean;
}) {
  return <div className={`empty ${compact ? "compact" : ""}`}>
    <div className="empty-icon"><Icon size={32} strokeWidth={1.2} aria-hidden="true" /></div>
    <h2>{title}</h2><p>{children}</p>{action}
  </div>;
}

export function Heading({ label, title, description, action }: { label: string; title: string; description: string; action?: ReactNode }) {
  return <header className="page-heading">
    <div><p className="eyebrow">{label}</p><h1>{title}</h1><p className="subtitle">{description}</p></div>
    {action}
  </header>;
}

export function SeasonPicker({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  return <fieldset className="season-picker"><legend>Seasons</legend>
    <div className="flex flex-wrap gap-2">
      {seasons.map(season => <button type="button" key={season} className="chip" aria-pressed={value.includes(season)}
        onClick={() => onChange(value.includes(season) ? value.filter(entry => entry !== season) : [...value, season])}>{season}</button>)}
    </div>
  </fieldset>;
}

export function Modal({ title, close, children, wide = false }: { title: string; close: () => void; children: ReactNode; wide?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => node?.close();
  }, []);
  return <dialog ref={dialog} className={wide ? "dialog wide" : "dialog"} aria-labelledby="modal-title"
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close();
    } }}>
    <header className="dialog-header"><h2 id="modal-title">{title}</h2><button type="button" className="icon-button" aria-label="Close dialog" onClick={close}><X size={20} /></button></header>
    {children}
  </dialog>;
}

export function Confirm({ title, message, action, close, run }: { title: string; message: string; action: string; close: () => void; run: () => Promise<void> }) {
  return <Modal title={title} close={close}>
    <ConfirmationBody message={message} action={action} close={close} run={run} />
  </Modal>;
}

function ConfirmationBody({ message, action, close, run }: { message: string; action: string; close: () => void; run: () => Promise<void> }) {
  const status = useRef<HTMLParagraphElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  return <form className="dialog-body" onSubmit={async event => {
    event.preventDefault();
    if (!submit.current || submit.current.disabled) return;
    submit.current.disabled = true;
    if (status.current) status.current.textContent = "";
    try { await run(); close(); } catch (error) {
      if (status.current) status.current.textContent = errorMessage(error);
    } finally { if (submit.current) submit.current.disabled = false; }
  }}>
    <p className="muted">{message}</p><p ref={status} className="error" role="alert" />
    <div className="dialog-actions"><button type="button" autoFocus className="button" onClick={close}>Cancel</button>
      <button ref={submit} className="button danger" type="submit">{action}</button></div>
  </form>;
}
