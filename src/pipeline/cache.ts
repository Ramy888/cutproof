import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

const dir = join(process.cwd(), ".cache");

export const cacheKey = (...parts: unknown[]) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex");

/** Paid calls are cached on disk so re-running the same clip costs nothing. */
export async function cached<T>(key: string, make: () => Promise<T>): Promise<{ value: T; hit: boolean }> {
  const file = join(dir, key + ".json");
  try {
    // FRESH=1 skips reads, so a recording shows real costs instead of cache hits.
    if (process.env.FRESH !== "1") return { value: JSON.parse(await readFile(file, "utf8")) as T, hit: true };
  } catch {
    // Missing or unreadable entry is a miss.
  }
  const value = await make();
  try {
    await mkdir(dir, { recursive: true });
    const temp = `${file}.${randomUUID()}`;
    await writeFile(temp, JSON.stringify(value));
    await rename(temp, file);
  } catch {
    // Hosts with a read-only filesystem just skip the cache.
  }
  return { value, hit: false };
}
