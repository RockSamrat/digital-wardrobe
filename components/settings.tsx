"use client";

import { useRef, useState } from "react";
import { Download, Monitor, Moon, Plus, Sun, Upload } from "lucide-react";
import type { Wardrobe } from "@/lib/model";
import { errorMessage, Heading, type Mutate } from "./ui";

export type Theme = "system" | "light" | "dark";

export default function Settings({ data, theme, setTheme, mutate, restore }: {
  data: Wardrobe; theme: Theme; setTheme: (theme: Theme) => void; mutate: Mutate; restore: (file: File) => void;
}) {
  const [category, setCategory] = useState("");
  const [categoryError, setCategoryError] = useState("");
  const [downloadError, setDownloadError] = useState("");
  const [adding, setAdding] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const themes = [{ key: "system", icon: Monitor }, { key: "light", icon: Sun }, { key: "dark", icon: Moon }] as const;

  async function download() {
    setDownloading(true); setDownloadError("");
    try {
      const response = await fetch("/api/backup");
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "The backup could not be downloaded.");
      }
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `vestis-wardrobe-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (error) { setDownloadError(errorMessage(error)); }
    finally { setDownloading(false); }
  }

  return <>
    <Heading label="Preferences" title="Settings" description="Manage appearance, categories, and local backups." />
    <div className="settings-grid">
      <section className="panel settings-panel"><h2>Appearance</h2><p className="muted">Choose a theme for this browser.</p>
        <div className="flex flex-wrap gap-2">{themes.map(({ key, icon: Icon }) => <button className="button capitalize" aria-pressed={theme === key} key={key}
          onClick={() => setTheme(key)}><Icon size={17} /> {key}</button>)}</div>
      </section>
      <section className="panel settings-panel"><h2>Backup and restore</h2><p className="muted">Export a copy of your clothing details, original images, categories, and outfits. Restoring replaces the current wardrobe.</p>
        <div className="flex flex-wrap gap-2">
          <button className="button primary" disabled={downloading} onClick={download}><Download size={17} /> {downloading ? "Exporting…" : "Export backup"}</button>
          <button className="button" onClick={() => file.current?.click()}><Upload size={17} /> Restore backup</button>
          <input ref={file} type="file" hidden accept=".json,application/json" aria-label="Select a backup file" onChange={event => {
            const selected = event.target.files?.[0];
            event.target.value = "";
            if (selected) restore(selected);
          }} />
        </div>
        {downloadError && <p role="alert" className="error">{downloadError}</p>}
      </section>
      <section className="panel settings-panel full"><h2>Clothing categories</h2>
        <div className="flex flex-wrap gap-2">{data.categories.map(entry => <span className="chip" key={entry.id}>{entry.name}</span>)}</div>
        <form className="category-form" onSubmit={async event => {
          event.preventDefault(); if (adding) return;
          setCategoryError(""); setAdding(true);
          try { await mutate("categories", "POST", { name: category }, "Category added."); setCategory(""); }
          catch (error) { setCategoryError(errorMessage(error)); }
          finally { setAdding(false); }
        }}>
          <label>Custom category<input maxLength={60} required value={category} placeholder="Category name" onChange={event => setCategory(event.target.value)} /></label>
          <button type="submit" className="button" disabled={adding}><Plus size={17} /> Add category</button>
        </form>
        {categoryError && <p role="alert" className="error">{categoryError}</p>}
      </section>
    </div>
  </>;
}

