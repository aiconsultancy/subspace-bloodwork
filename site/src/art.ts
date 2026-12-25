// Drawings: the wordmark, the mark, and the sample tubes that show parity.
import { statusClass, type Crate } from "./data.ts";
import { html, raw, type Raw } from "./html.ts";

/** A liquid level in a circle: a flat chord with a slight meniscus. */
function level(cx: number, cy: number, r: number, share: number) {
  if (share <= 0) return "";
  if (share >= 1) return `<circle class="fluid" cx="${cx}" cy="${cy}" r="${r}"/>`;
  const y = cy + r - 2 * r * share;
  const half = Math.sqrt(r * r - (y - cy) ** 2);
  const large = share > 0.5 ? 1 : 0;
  const f = (n: number) => n.toFixed(2);
  return `<path class="fluid" d="M${f(cx - half)} ${f(y)}Q${cx} ${f(y + r / 8)} ${f(cx + half)} ${f(y)}A${r} ${r} 0 ${large} 1 ${f(cx - half)} ${f(y)}Z"/>`;
}

const bowl = (cx: number, share: number) => `<circle cx="${cx}" cy="25" r="10"/>${level(cx, 25, 8.8, share)}`;

/** "bloodwork" as one line. Its five bowls fill from left to right. */
export const wordmark = raw(
  `<svg class="wordmark" viewBox="0 0 215 38" role="img" aria-label="Subspace Bloodwork"><g class="line">` +
    `<path d="M3 2V35"/>${bowl(13, 0)}<path d="M31 2V35"/>${bowl(49, 0.3)}${bowl(77, 0.5)}${bowl(105, 0.72)}<path d="M115 2V35"/>` +
    `<path d="M123 15V28.5a6.5 6.5 0 0 0 13 0V15M136 28.5a6.5 6.5 0 0 0 13 0V15"/>${bowl(167, 1)}` +
    `<path d="M185 15V35M185 25a10 10 0 0 1 9-9.95M199 2V35M212 15 199.5 26.5M203.5 23 213 35"/></g></svg>`,
);

const markBody = `<circle cx="15" cy="18" r="11.5"/>${level(15, 18, 10.2, 0.5)}<circle class="moon" cx="27.4" cy="5" r="2.6"/>`;
export const mark = raw(`<svg class="mark" viewBox="0 0 32 32" aria-hidden="true"><g class="line">${markBody}</g></svg>`);

export const favicon =
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.line{fill:none;stroke:#12201e;stroke-width:3.4}.fluid,.moon{fill:#9a1a2c;stroke:none}` +
  `@media(prefers-color-scheme:dark){.line{stroke:#e2eae7}.fluid,.moon{fill:#cc343f}}</style><g class="line">${markBody}</g></svg>`;

/** Share of a crate that is ported, from 0 to 1. */
export function share(crate: Pick<Crate, "status" | "tests" | "ported">): number {
  if (crate.status === "ported") return 1;
  if (crate.status !== "partial") return 0;
  return Math.min(0.95, Math.max(0.01, crate.tests ? (crate.ported ?? 0) / crate.tests : 0));
}

/** A tick marks a ported crate, so that ported and partial differ in shape and not only in level. */
const tick = (y: number) => `<path class="tick" d="M5.4 ${y}l1.9 1.9 3.3-3.9"/>`;

/** Two bars mark a deferred crate. */
const pause = (y: number, length: number) => `<path class="pause" d="M6.3 ${y}v${length}M9.7 ${y}v${length}"/>`;

/** A small ring for a table row. It fills like a tube. */
export const ring = (crate: Pick<Crate, "status" | "tests" | "ported">) => {
  const fill = crate.status === "ported" ? level(8, 8, 5.9, 1) + tick(8.2) : level(8, 8, 4.4, share(crate) && Math.max(0.35, share(crate)));
  return raw(`<svg class="ring ${statusClass(crate.status)}" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.6"/>${fill}${crate.status === "deferred" ? pause(5.5, 5) : ""}</svg>`);
};

/** One crate as a tube that hangs from the rack. Its length is the square root of its Rust lines. */
export function tube(crate: Crate, longest: number): Raw {
  const length = Math.round(16 + 122 * Math.sqrt(crate.lines / longest));
  const bottom = length - 1.5;
  const fill = share(crate);
  // A started crate always shows some fluid, also in a short tube.
  const surface = bottom - 1.5 - Math.max(6, (length - 9) * fill);
  const inside = `M4.5 6V${bottom - 5}a3.5 3.5 0 0 0 7 0V6Z`;
  const id = `level-${crate.name}`;
  return html`<svg class="tube ${statusClass(crate.status)}" viewBox="0 0 16 ${length}" aria-hidden="true">${
    fill > 0 &&
    html`<clipPath id="${id}"><path d="${raw(inside)}"/></clipPath><g clip-path="url(#${id})"><path class="fluid" d="M0 ${surface.toFixed(1)}Q8 ${(surface + 2).toFixed(1)} 16 ${surface.toFixed(1)}V${length}H0Z"/></g>${crate.status === "ported" && raw(tick(surface + 5))}`
  }<path class="glass" d="M1 1.5H15M2.5 1.5V${(bottom - 5.5).toFixed(1)}a5.5 5.5 0 0 0 11 0V1.5"/>${crate.status === "deferred" && raw(pause(6.5, 7))}</svg>`;
}
