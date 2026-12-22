"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Grid2X2, Layers3, LayoutGrid, Plus, Settings2, Shirt, SunMoon } from "lucide-react";
import type { Garment, Outfit, Wardrobe } from "@/lib/model";
import { Overview, SavedOutfits, WardrobeView } from "./collection";
import GarmentForm from "./garment-form";
import OutfitBuilder from "./outfit-builder";
import Settings, { type Theme } from "./settings";
import { api, Confirm, errorMessage, type Mutate } from "./ui";

const sections = [
  { id: "overview", label: "Overview", icon: LayoutGrid },
  { id: "wardrobe", label: "Wardrobe", icon: Shirt },
  { id: "outfit-builder", label: "Outfit Builder", icon: Grid2X2 },
  { id: "saved-outfits", label: "Saved Outfits", icon: Layers3 },
  { id: "settings", label: "Settings", icon: Settings2 },
] as const;
type Section = typeof sections[number]["id"];
type Confirmation = { title: string; message: string; action: string; run: () => Promise<void> };

export default function WardrobeApp() {
  const [data, setData] = useState<Wardrobe>();
  const [loadError, setLoadError] = useState("");
  const [section, setSection] = useState<Section>("wardrobe");
  const [theme, setThemeState] = useState<Theme>("system");
  const [category, setCategory] = useState("");
  const [favorites, setFavorites] = useState(false);
  const [garment, setGarment] = useState<Garment | null>();
  const [outfit, setOutfit] = useState<Outfit>();
  const [confirmation, setConfirmation] = useState<Confirmation>();
  const [notice, setNotice] = useState<{ text: string; error: boolean }>();
  const queue = useRef(Promise.resolve());
  const notify = (text: string, error = false) => setNotice({ text, error });

  const load = useCallback(async () => {
    setLoadError("");
    try { setData(await api<Wardrobe>("wardrobe")); }
    catch (error) { setLoadError(errorMessage(error)); }
  }, []);

  useEffect(() => {
    const sync = () => {
      const id = window.location.hash.slice(1);
      setSection(sections.find(entry => entry.id === id)?.id ?? "wardrobe");
    };
    sync();
    window.addEventListener("hashchange", sync);
    const stored = document.documentElement.dataset.theme;
    if (stored === "light" || stored === "dark") setThemeState(stored);
    void load();
    return () => window.removeEventListener("hashchange", sync);
  }, [load]);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 4800);
    return () => clearTimeout(timer);
  }, [notice]);

  function setTheme(value: Theme) {
    document.documentElement.dataset.theme = value;
    try { localStorage.setItem("forma-theme", value); } catch { /* Theme still applies for this session. */ }
    setThemeState(value);
  }

  const mutate: Mutate = (path, method, body, success) => {
    const next = queue.current.then(async () => {
      setData(await api<Wardrobe>(path, method, body));
      if (success) notify(success);
    });
    queue.current = next.catch(() => {});
    return next;
  };

  function navigate(next: Section) {
    if (section !== next) window.scrollTo(0, 0);
    setSection(next);
    if (window.location.hash !== `#${next}`) window.location.hash = next;
  }

  function openWardrobe(categoryId = "", favoriteOnly = false) {
    setCategory(categoryId); setFavorites(favoriteOnly); navigate("wardrobe");
  }

  function openBuilder(selectedOutfit?: Outfit) {
    setOutfit(selectedOutfit); navigate("outfit-builder");
  }

  function removeGarment(selected: Garment) {
    setGarment(undefined);
    setConfirmation({
      title: "Delete clothing",
      message: `Delete “${selected.name}” from your wardrobe? It will also be removed from any outfits that use it.`,
      action: "Delete clothing", run: () => mutate(`garments/${selected.id}`, "DELETE", undefined, "Clothing deleted."),
    });
  }

  function removeOutfit(selected: Outfit) {
    setConfirmation({
      title: "Delete outfit", message: `Delete “${selected.name}” from your saved outfits?`,
      action: "Delete outfit", run: () => mutate(`outfits/${selected.id}`, "DELETE", undefined, "Outfit deleted."),
    });
  }

  const clothing = {
    add: () => setGarment(null), edit: setGarment,
    favorite: (selected: Garment) => {
      void mutate(`garments/${selected.id}`, "PATCH", { favorite: !selected.favorite }).catch(error => notify(errorMessage(error), true));
    },
  };

  return <div className="app-shell">
    <a href="#main-content" className="skip-link" onClick={event => { event.preventDefault(); document.getElementById("main-content")?.focus(); }}>Skip to content</a>
    <header className="topbar"><div className="topbar-inner">
      <a className="wordmark" href="#wardrobe" onClick={event => { event.preventDefault(); openWardrobe(); }} aria-label="Forma wardrobe">
        <span className="brand-icon"><Layers3 size={20} strokeWidth={1.7} /></span> FORMA<span className="wordmark-dot">.</span>
      </a>
      <nav className="main-nav" aria-label="Main navigation">
        {sections.map(({ id, label, icon: Icon }) => <a href={`#${id}`} key={id} aria-current={section === id ? "page" : undefined}
          onClick={event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            if (id === "wardrobe") openWardrobe();
            else if (id === "outfit-builder") openBuilder();
            else navigate(id);
          }}><Icon size={15} aria-hidden="true" /><span>{label}</span></a>)}
      </nav>
      <div className="header-actions">
        <button type="button" className="icon-button theme-toggle" onClick={() => {
          const isDark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
          setTheme(isDark ? "light" : "dark");
        }} aria-label="Toggle light and dark mode" title="Toggle light and dark mode"><SunMoon size={20} /></button>
        <button className="button primary header-add" disabled={!data} onClick={clothing.add}><Plus size={18} /> Add clothing</button>
      </div>
    </div></header>
    <main id="main-content" tabIndex={-1} className="frame">
      {!data ? <div className="loading" role={loadError ? "alert" : "status"}>
        {loadError ? <><p>{loadError}</p><button className="button" onClick={load}>Try again</button></> : <p>Loading wardrobe…</p>}
      </div> : <>
        {section === "wardrobe" && <WardrobeView data={data} {...clothing} category={category} setCategory={setCategory} favorites={favorites} setFavorites={setFavorites} />}
        {section === "overview" && <Overview data={data} {...clothing} openWardrobe={openWardrobe} openOutfits={() => navigate("saved-outfits")} editOutfit={openBuilder} />}
        {section === "outfit-builder" && <OutfitBuilder key={outfit?.id ?? "new"} data={data} outfit={outfit} mutate={mutate}
          finish={() => { setOutfit(undefined); navigate("saved-outfits"); }} cancel={() => navigate("saved-outfits")} addClothing={clothing.add} />}
        {section === "saved-outfits" && <SavedOutfits data={data} create={() => openBuilder()} edit={openBuilder} remove={removeOutfit} />}
        {section === "settings" && <Settings data={data} theme={theme} setTheme={setTheme} mutate={mutate} restore={file => setConfirmation({
          title: "Restore wardrobe backup", message: `Restore “${file.name}”? This replaces your current clothing, categories, and saved outfits.`,
          action: "Replace wardrobe", run: async () => {
            await mutate("backup", "POST", file, "Wardrobe restored.");
            setCategory(""); setFavorites(false); setOutfit(undefined);
          },
        })} />}
      </>}
    </main>
    <footer className="footer"><div><span className="footer-brand">FORMA.</span><span>Personal wardrobe</span></div><span className="local"><i /> Stored on this device</span></footer>
    {notice && <div className={`toast ${notice.error ? "error" : ""}`} role={notice.error ? "alert" : "status"}>{notice.text}</div>}
    {data && garment !== undefined && <GarmentForm key={garment?.id ?? "new"} garment={garment ?? undefined} categories={data.categories}
      close={() => setGarment(undefined)} remove={() => { if (garment) removeGarment(garment); }} mutate={mutate} />}
    {confirmation && <Confirm {...confirmation} close={() => setConfirmation(undefined)} />}
  </div>;
}
