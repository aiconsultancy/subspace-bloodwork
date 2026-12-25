// HTML templates that escape every value unless it is already Raw.
export class Raw {
  constructor(readonly text: string) {}
  toString() {
    return this.text;
  }
}

export type Value = Raw | string | number | null | undefined | false | Value[];

export const raw = (text: string) => new Raw(text);

export const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function render(value: Value): string {
  if (value === null || value === undefined || value === false) return "";
  if (Array.isArray(value)) return value.map(render).join("");
  return value instanceof Raw ? value.text : escape(String(value));
}

export const html = (parts: TemplateStringsArray, ...values: Value[]) =>
  new Raw(parts.reduce((out, part, i) => out + render(values[i - 1]) + part));

export const slug = (text: string) =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

export const number = (n: number) => n.toLocaleString("en-GB");

export const day = (date: string | Date) =>
  new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
