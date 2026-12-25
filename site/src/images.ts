// Copies proof images from pull request bodies into the site. The page then
// loads images only from its own origin.
import { join } from "node:path";
import { markdown } from "./markdown.ts";

export interface Proof {
  file: string;
  width?: number;
  height?: number;
}

const maxBytes = 10_000_000;
const maxImages = 12;

/** The address to download, or undefined if the image is not on a GitHub host. */
export function githubImage(src: string): string | undefined {
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return undefined;
  }
  if (url.protocol !== "https:" || url.port || url.username) return undefined;
  if (["raw.githubusercontent.com", "user-images.githubusercontent.com"].includes(url.hostname)) return url.href;
  if (url.hostname !== "github.com") return undefined;
  if (url.pathname.startsWith("/user-attachments/assets/")) return url.href;
  const file = url.pathname.match(/^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/);
  return file ? `https://raw.githubusercontent.com/${file[1]}/${file[2]}` : undefined;
}

/** File type and size from the first bytes. SVG is not in the list: it can hold scripts. */
export function inspect(bytes: Uint8Array): Omit<Proof, "file"> & { type: string } | undefined {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < 24) return undefined;
  if (ascii(1, 4) === "PNG") return { type: "png", width: view.getUint32(16), height: view.getUint32(20) };
  if (ascii(0, 4) === "GIF8") return { type: "gif", width: view.getUint16(6, true), height: view.getUint16(8, true) };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { type: "webp" };
  if (view.getUint16(0) === 0xffd8) return { type: "jpg" };
  return undefined;
}

export function imageSources(body: string): string[] {
  const found: string[] = [];
  markdown(body, { base: "https://github.com/", image: (src) => (found.push(src), "") });
  return [...new Set(found)].slice(0, maxImages);
}

export async function saveImage(src: string, dist: string): Promise<Proof | undefined> {
  const address = githubImage(src);
  if (!address) return undefined;
  try {
    const response = await fetch(address, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    if (Number(response.headers.get("content-length")) > maxBytes) throw new Error("larger than 10 MB");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error("larger than 10 MB");
    const kind = inspect(bytes);
    if (!kind) throw new Error("not a PNG, JPEG, GIF or WebP file");
    const file = `proof/${Bun.hash(bytes).toString(16)}.${kind.type}`;
    await Bun.write(join(dist, file), bytes);
    return { file, width: kind.width, height: kind.height };
  } catch (error) {
    console.warn(`::warning::Image left out: ${address}: ${error instanceof Error ? error.message : error}`);
    return undefined;
  }
}
