import { isDeepStrictEqual } from "node:util";
import * as local from "../lib/store.ts";
import * as cloud from "../lib/supabase-store.ts";

if (!process.env.SUPABASE_DB_URL) {
  console.error("Set SUPABASE_DB_URL in .env.local before running the migration.");
  process.exit(1);
}

try {
  const backup = local.exportBackup();
  console.log(`Migrating ${backup.garments.length} clothes, ${backup.outfits.length} outfits and ${backup.categories.length} categories.`);
  await cloud.restoreBackup(backup, true);
  const uploaded = await cloud.exportBackup();
  const comparable = (data: typeof backup) => JSON.parse(JSON.stringify({ ...data, garments: data.garments.map(({ imageVersion, ...garment }) => garment) }));
  // Verify existing IDs, details, placement order and every original image byte.
  if (!isDeepStrictEqual(comparable(uploaded), comparable(backup))) throw new Error("The migrated wardrobe did not match the local backup.");
  console.log("Migration complete. All wardrobe records and original images were verified.");
} catch (error) {
  console.error(error instanceof Error ? error.message : "Migration failed.");
  process.exitCode = 1;
} finally {
  local.closeStore();
  await cloud.closeStore();
}
