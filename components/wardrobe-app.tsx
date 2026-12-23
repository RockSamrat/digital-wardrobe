"use client";

import { useCallback, useEffect, useRef, useState, type MouseEvent } from "react";
import { Ellipsis, SunMoon } from "lucide-react";
import type { Garment, Outfit, Wardrobe } from "@/lib/model";
import { Overview, SavedOutfits, WardrobeView } from "./collection";
import GarmentForm from "./garment-form";
import OutfitBuilder from "./outfit-builder";
import Settings, { type Theme } from "./settings";
import { api, Confirm, errorMessage, type Mutate } from "./ui";

const sections = ["wardrobe", "saved-outfits", "outfit-builder", "overview", "settings"] as const;
type Section = typeof sections[number];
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
  const menu = useRef<HTMLDivElement>(null);
  const notify = (text: string, error = false) => setNotice({ text, error });

  const load = useCallback(async () => {
    setLoadError("");
    try { setData(await api<Wardrobe>("wardrobe")); }
    catch (error) { setLoadError(errorMessage(error)); }
  }, []);

  useEffect(() => {
    const sync = () => {
      const id = window.location.hash.slice(1);
      setSection(sections.find(entry => entry === id) ?? "wardrobe");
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

  function follow(event: MouseEvent<HTMLAnchorElement>, next: Section) {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    menu.current?.hidePopover();
    if (next === "wardrobe") openWardrobe();
    else navigate(next);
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
      <a className="wordmark" href="#wardrobe" onClick={event => follow(event, "wardrobe")} aria-label="Forma wardrobe">Forma.</a>
      <nav className="main-nav" aria-label="Main navigation">
        <a href="#wardrobe" aria-current={section === "wardrobe" ? "page" : undefined} onClick={event => follow(event, "wardrobe")}>Wardrobe</a>
        <a href="#saved-outfits" aria-current={section === "saved-outfits" ? "page" : section === "outfit-builder" ? "location" : undefined}
          onClick={event => follow(event, "saved-outfits")}>Outfits</a>
      </nav>
      <div className="header-more">
        <button type="button" className="icon-button" aria-label="More options" popoverTarget="header-options"><Ellipsis size={21} aria-hidden="true" /></button>
        <div id="header-options" ref={menu} className="header-options" popover="auto">
          <a href="#overview" onClick={event => follow(event, "overview")} aria-current={section === "overview" ? "page" : undefined}>Overview</a>
          <a href="#settings" onClick={event => follow(event, "settings")} aria-current={section === "settings" ? "page" : undefined}>Settings</a>
          <button type="button" onClick={() => {
            const isDark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
            setTheme(isDark ? "light" : "dark");
          }}><SunMoon size={16} aria-hidden="true" /> Toggle theme</button>
          <p>Stored on this device</p>
        </div>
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
    {notice && <div className={`toast ${notice.error ? "error" : ""}`} role={notice.error ? "alert" : "status"}>{notice.text}</div>}
    {data && garment !== undefined && <GarmentForm key={garment?.id ?? "new"} garment={garment ?? undefined} categories={data.categories}
      close={() => setGarment(undefined)} remove={() => { if (garment) removeGarment(garment); }} mutate={mutate} />}
    {confirmation && <Confirm {...confirmation} close={() => setConfirmation(undefined)} />}
  </div>;
}
