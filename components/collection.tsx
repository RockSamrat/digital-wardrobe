"use client";

import { useState } from "react";
import { Layers3, Plus, Search, Shirt, SlidersHorizontal, Trash2 } from "lucide-react";
import { seasons, type Garment, type Outfit, type Wardrobe } from "@/lib/model";
import { Empty, GarmentImage } from "./ui";
import { OutfitPreview } from "./outfit-builder";

type ClothingActions = { add: () => void; edit: (garment: Garment) => void };

function GarmentGrid({ garments, data, edit }: { garments: Garment[]; data: Wardrobe; edit: ClothingActions["edit"] }) {
  return <div className="garment-grid">{garments.map(garment => {
    const category = data.categories.find(entry => entry.id === garment.categoryId);
    return <article className="garment-card" key={garment.id}>
      <button className="garment-link" type="button" onClick={() => edit(garment)}>
        <div className="garment-image"><GarmentImage garment={garment} alt="" /></div>
        <div className="garment-caption"><h3>{garment.name}</h3><p>{[garment.subcategory || category?.name, garment.brand].filter(Boolean).join(" · ")}</p></div>
      </button>
    </article>;
  })}</div>;
}

export function WardrobeView({ data, add, edit, category, setCategory, favorites, setFavorites }: {
  data: Wardrobe; category: string; setCategory: (category: string) => void; favorites: boolean; setFavorites: (value: boolean) => void;
} & ClothingActions) {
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
    <header className="page-heading collection-heading">
      <h1>Wardrobe</h1>
      <button className="button primary collection-add" type="button" onClick={add}><Plus size={18} aria-hidden="true" /> Add clothing</button>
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
    <header className="page-heading collection-heading">
      <h1>Outfits</h1>
      <button className="button primary collection-add" type="button" onClick={create}><Plus size={18} aria-hidden="true" /> Build outfit</button>
    </header>
    {data.outfits.length ? <div className="outfit-grid">{data.outfits.map(outfit => <article className="outfit-card" key={outfit.id}>
      <button className="outfit-link" type="button" onClick={() => edit(outfit)} aria-label={`Edit ${outfit.name}`}>
        <OutfitPreview outfit={outfit} garments={data.garments} />
        <h2 className="outfit-caption">{outfit.name}</h2>
      </button>
      <button type="button" className="icon-button outfit-delete" onClick={() => remove(outfit)}
        aria-label={`Delete ${outfit.name}`} title={`Delete ${outfit.name}`}><Trash2 size={16} aria-hidden="true" /></button>
    </article>)}</div> : <div className="outfits-empty">
      <Layers3 size={26} strokeWidth={1.4} aria-hidden="true" /><h2>No outfits yet</h2>
    </div>}
  </>;
}
