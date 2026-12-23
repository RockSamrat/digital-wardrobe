"use client";

import { useState } from "react";
import { ArrowRight, Heart, Layers3, Plus, Search, Shirt, SlidersHorizontal } from "lucide-react";
import { seasons, type Garment, type Outfit, type Wardrobe } from "@/lib/model";
import { Empty, GarmentImage, Heading } from "./ui";
import { OutfitPreview } from "./outfit-builder";

type ClothingActions = { add: () => void; edit: (garment: Garment) => void; favorite: (garment: Garment) => void };

function GarmentGrid({ garments, data, edit, favorite }: { garments: Garment[]; data: Wardrobe; edit: ClothingActions["edit"]; favorite?: ClothingActions["favorite"] }) {
  return <div className="garment-grid">{garments.map(garment => {
    const category = data.categories.find(entry => entry.id === garment.categoryId);
    return <article className="garment-card" key={garment.id}>
      <button className="garment-link" type="button" onClick={() => edit(garment)}>
        <div className="garment-image"><GarmentImage garment={garment} alt="" /></div>
        <div className="garment-caption"><h3>{garment.name}</h3><p>{[garment.subcategory || category?.name, garment.brand].filter(Boolean).join(" · ")}</p></div>
      </button>
      {favorite && <button className="icon-button favorite" type="button" aria-label={`Favorite ${garment.name}`} aria-pressed={garment.favorite}
        onClick={() => favorite(garment)}><Heart size={18} fill={garment.favorite ? "currentColor" : "none"} /></button>}
    </article>;
  })}</div>;
}

export function WardrobeView({ data, add, edit, category, setCategory, favorites, setFavorites }: {
  data: Wardrobe; category: string; setCategory: (category: string) => void; favorites: boolean; setFavorites: (value: boolean) => void;
} & Pick<ClothingActions, "add" | "edit">) {
  const [query, setQuery] = useState("");
  const [season, setSeason] = useState("");
  const [sort, setSort] = useState("newest");
  const [showFilters, setShowFilters] = useState(false);
  const [color, setColor] = useState("");
  const search = query.trim().toLowerCase();
  const colors = [...new Set(data.garments.flatMap(garment => [garment.primaryColor, garment.secondaryColor]).filter(Boolean))].sort();
  const visible = data.garments.filter(garment => {
    const haystack = [garment.name, garment.brand, garment.primaryColor, garment.secondaryColor, garment.subcategory,
      garment.material, garment.notes, ...garment.tags, data.categories.find(entry => entry.id === garment.categoryId)?.name].join(" ").toLowerCase();
    return (!category || garment.categoryId === category) && (!favorites || garment.favorite) &&
      (!season || garment.seasons.includes(season)) && (!color || [garment.primaryColor, garment.secondaryColor].includes(color)) &&
      (!search || haystack.includes(search));
  });
  if (sort === "oldest") visible.reverse();
  if (sort === "az" || sort === "za") visible.sort((a, b) => a.name.localeCompare(b.name) * (sort === "az" ? 1 : -1));

  const filtersActive = Boolean(category || favorites || season || color || sort !== "newest");

  return <>
    <header className="page-heading wardrobe-heading">
      <h1>Wardrobe</h1>
      <button className="button primary wardrobe-add" type="button" onClick={add}><Plus size={18} aria-hidden="true" /> Add clothing</button>
    </header>
    <section aria-label="Wardrobe collection">
      <div className="collection-bar">
        <div className="search"><Search size={17} aria-hidden="true" /><input type="search" aria-label="Search wardrobe" value={query}
          onChange={event => setQuery(event.target.value)} placeholder="Search wardrobe" /></div>
        <button className="button quiet" type="button" aria-expanded={showFilters} aria-controls="wardrobe-filters"
          onClick={() => setShowFilters(!showFilters)}><SlidersHorizontal size={16} aria-hidden="true" /> Filter &amp; sort
          {filtersActive && <><span className="filter-indicator" aria-hidden="true" /><span className="sr-only"> (active)</span></>}
        </button>
      </div>
      <div id="wardrobe-filters" className="filter-panel" hidden={!showFilters}>
        <label>Category<select value={category} onChange={event => setCategory(event.target.value)}>
          <option value="">All categories</option>{data.categories.map(entry => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select></label>
        <label>Season<select value={season} onChange={event => setSeason(event.target.value)}><option value="">All seasons</option>{seasons.map(entry => <option key={entry}>{entry}</option>)}</select></label>
        <label>Color<select value={color} onChange={event => setColor(event.target.value)}><option value="">All colors</option>{colors.map(entry => <option key={entry}>{entry}</option>)}</select></label>
        <label>Sort by<select value={sort} onChange={event => setSort(event.target.value)}>
          <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="az">Name A–Z</option><option value="za">Name Z–A</option>
        </select></label>
        <label className="favorites-filter"><input type="checkbox" checked={favorites} onChange={event => setFavorites(event.target.checked)} /> Favorites only</label>
      </div>
      {visible.length ? <div className="wardrobe-gallery"><GarmentGrid garments={visible} data={data} edit={edit} /></div> :
        data.garments.length ? <Empty icon={Search} title="No matching pieces" action={<button className="button" onClick={() => {
          setCategory(""); setFavorites(false); setQuery(""); setSeason(""); setColor("");
        }}>Clear filters</button>}>Try another search or clear your filters.</Empty> :
        <Empty icon={Shirt} title="Your wardrobe starts here" action={<button className="button primary" onClick={add}><Plus size={18} /> Add clothing</button>}>
          Upload a photo of something you own to add your first piece.</Empty>}
    </section>
  </>;
}

export function SavedOutfits({ data, create, edit, remove }: { data: Wardrobe; create: () => void; edit: (outfit: Outfit) => void; remove: (outfit: Outfit) => void }) {
  return <>
    <Heading label="Outfit archive" title="Outfits" description="Revisit and refine your outfit combinations."
      action={<button className="button primary" onClick={create}><Plus size={17} /> New outfit</button>} />
    {data.outfits.length ? <div className="outfit-grid">{data.outfits.map(outfit => <article className="panel outfit-card" key={outfit.id}>
      <button className="outfit-link" type="button" onClick={() => edit(outfit)}>
        <OutfitPreview outfit={outfit} garments={data.garments} />
        <div className="outfit-caption"><h2>{outfit.name}</h2><p>{[outfit.occasion, ...outfit.seasons].filter(Boolean).join(" · ") || `${outfit.placements.length} pieces`}</p></div>
      </button>
      <div className="outfit-actions"><button className="button" onClick={() => edit(outfit)}>Edit outfit</button><button className="button text-danger" onClick={() => remove(outfit)}>Delete</button></div>
    </article>)}</div> : <Empty icon={Layers3} title="No saved outfits" action={<button className="button primary" onClick={create}><Plus size={17} /> Build an outfit</button>}>
      Create an outfit from pieces in your wardrobe and save it here.</Empty>}
  </>;
}

export function Overview({ data, add, edit, favorite, openWardrobe, openOutfits, editOutfit }: {
  data: Wardrobe; openWardrobe: (category?: string, favorites?: boolean) => void; openOutfits: () => void; editOutfit: (outfit: Outfit) => void;
} & ClothingActions) {
  const favorites = data.garments.filter(garment => garment.favorite);
  return <>
    <Heading label="Personal catalogue" title="Overview" description="Your wardrobe and outfit archive at a glance." />
    <div className="stats">
      <button className="panel stat" onClick={() => openWardrobe()}><Shirt size={20} /><strong>{data.garments.length}</strong><span>Clothing pieces</span><ArrowRight size={17} /></button>
      <button className="panel stat" onClick={() => openWardrobe("", true)}><Heart size={20} /><strong>{favorites.length}</strong><span>Favorites</span><ArrowRight size={17} /></button>
      <button className="panel stat" onClick={openOutfits}><Layers3 size={20} /><strong>{data.outfits.length}</strong><span>Saved outfits</span><ArrowRight size={17} /></button>
    </div>
    <section className="overview-section"><div className="section-title"><h2>Items by category</h2></div>
      <div className="category-summary">{data.categories.map(category => <button type="button" className="button" key={category.id} onClick={() => openWardrobe(category.id)}>
        {category.name} <span>{data.garments.filter(garment => garment.categoryId === category.id).length}</span>
      </button>)}</div>
    </section>
    <section className="overview-section"><div className="section-title"><h2>Recently added</h2><button className="button quiet" onClick={() => openWardrobe()}>View wardrobe <ArrowRight size={16} /></button></div>
      {data.garments.length ? <GarmentGrid data={data} garments={data.garments.slice(0, 4)} edit={edit} favorite={favorite} /> :
        <Empty compact icon={Shirt} title="No recent pieces" action={<button className="button" onClick={add}><Plus size={16} /> Add clothing</button>}>New uploads will appear here.</Empty>}
    </section>
    <section className="overview-section"><div className="section-title"><h2>Favorite pieces</h2><button className="button quiet" onClick={() => openWardrobe("", true)}>View favorites <ArrowRight size={16} /></button></div>
      {favorites.length ? <GarmentGrid data={data} garments={favorites.slice(0, 4)} edit={edit} favorite={favorite} /> : <p className="overview-empty">Tap the heart on a garment to save it as a favorite.</p>}
    </section>
    <section className="overview-section"><div className="section-title"><h2>Saved outfits</h2><button className="button quiet" onClick={openOutfits}>View outfits <ArrowRight size={16} /></button></div>
      {data.outfits.length ? <div className="outfit-grid">{data.outfits.slice(0, 3).map(outfit => <button className="panel outfit-link" key={outfit.id} onClick={() => editOutfit(outfit)}>
        <OutfitPreview outfit={outfit} garments={data.garments} /><div className="outfit-caption"><h3>{outfit.name}</h3></div>
      </button>)}</div> : <p className="overview-empty">Your saved combinations will appear here.</p>}
    </section>
  </>;
}
