# Vestis · Personal Digital Wardrobe

Vestis is a local visual catalogue of the clothes you own. It opens on an empty wardrobe with six starting categories.

## Installation and startup

Install **Node.js 22.16 or newer**, then run these commands from the project directory.

```sh
npm install
npm run dev
```

In Windows PowerShell, if script execution is disabled and `npm` fails to launch, use `npm.cmd install` and `npm.cmd run dev`. You can also use `npm.cmd` for the other npm commands below.
Open **http://127.0.0.1:3000**. The first dependency installation needs npm registry access. Everyday use needs no external service, account, or API key. The startup scripts bind to the loopback interface.

To run the production build locally:

```sh
npm run build
npm start
```

Run `npm test` for the SQLite and route integration test and `npm run typecheck` for the TypeScript check.

## Deploying with Supabase and Vercel

Vestis can use a shared Supabase PostgreSQL database to sync the wardrobe across devices. The application keeps the originals in the database alongside the clothing and outfit details. The server creates its private `vestis` schema automatically.

1. Create a Supabase project. Open **Connect** and choose the **Transaction pooler** (port 6543). Copy the connection URI and replace the database password placeholder, URL-encoding special characters in the database password.
2. Copy `.env.example` to `.env.local`. Set `SUPABASE_DB_URL` to that connection URI and keep it private. The local file is ignored by Git. The bundled `prod-ca-2021.crt` is Supabase's public CA certificate, used to verify database TLS. If Supabase rotates the CA, download its replacement from **Database Settings → SSL Configuration** and update the file.
3. To copy an existing local wardrobe, run `npm run migrate:supabase`. The migration only runs against an empty cloud wardrobe and verifies every image and record afterward. Your local database is retained.
4. In the Vercel project settings, add `SUPABASE_DB_URL` as a server-only environment variable, then redeploy. Ensure the new deployment is active.
5. Open Vestis directly. Anyone with the site URL can view, edit, delete and restore the shared wardrobe.

When `SUPABASE_DB_URL` is unset, local development continues to use SQLite. A Vercel deployment requires `SUPABASE_DB_URL`. The same backup and restore interface works with either backend, and large cloud uploads are split into smaller requests to fit Vercel's function limits.

`vercel.json` places the API in Sydney (`syd1`) to match the Supabase database in `ap-southeast-2`. If you move the database to another region, update the Vercel region accordingly. Garment previews are compressed to WebP, generated automatically and stored in Supabase. Versioned preview URLs are cached by browsers and the Vercel CDN for seven days. A browser-local catalogue snapshot displays immediately on repeat visits while the current data loads in the background.

## Using the wardrobe

- **Add clothing** accepts a photo by drag and drop or file selection. PNG, WebP, and JPEG images up to 20 MB are supported. Open a piece from its card to edit it or mark it as a favorite.
- **Wardrobe** keeps search visible. **Filter & sort** groups category, season, color, favorites, and sort controls. Add custom categories in **Settings**.
- Choose **Build outfit** in **Outfits**. Click a wardrobe piece to add it or drag it from the library onto the canvas. Move it by dragging, resize it by dragging the corner handle or using the Size slider, and rotate it with the round handle or the **Rotation** field. Drag its row in **Layers** to change the stacking order. The frontmost layer appears first. The arrow buttons also move the selected layer. A focused garment can also be moved with the keyboard arrow keys.
- **Outfits** lets you reopen, edit, and delete saved combinations. Deleting clothing removes its placements from outfits. The saved outfit and its tags remain available for editing.
- Open **Settings** from the header menu to choose light, dark, or system mode. The theme preference is stored in the browser.

## Architecture and storage

- `app/` contains the Next.js App Router shell, Tailwind entry point, and JSON/image routes.
- `components/` contains the collection, garment form, canvas, settings, and shared interface components.
- `lib/` contains TypeScript data models, input validation, and the SQLite store.
- `data/wardrobe.sqlite` stores categories, garment details, original image bytes, and outfit layouts. The gallery and editor display optimized previews with original proportions and transparency, and exported backups retain the original image bytes. The SQLite WAL and SHM files may appear while the app is open.
- Set `WARDROBE_DATA_DIR` before startup to use a different local data directory. The app creates the directory and database on first use.

## Backups

In **Settings**, choose **Export backup** to download a versioned JSON file containing the catalogue, original image bytes, categories, and outfit layouts. Keep that file somewhere separate from the app directory.

To recover the wardrobe or migrate to another installation, choose **Restore backup**, select the exported file, and confirm replacement. Restore validates the backup and its references before replacing the existing wardrobe in one SQLite transaction. Backups contain your photos and notes and should be kept private.

