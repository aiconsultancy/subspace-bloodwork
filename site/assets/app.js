// The theme button and the changelog filters. The pages work without this file.
const root = document.documentElement;
const themeButton = document.querySelector(".theme");
themeButton.hidden = false;
themeButton.addEventListener("click", () => {
  const current = root.dataset.theme ?? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  root.dataset.theme = current === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("theme", root.dataset.theme);
  } catch {}
});

const form = document.querySelector(".filters");
if (form) {
  const entries = [...document.querySelectorAll(".entry")].map((element) => ({
    element,
    type: element.dataset.type,
    areas: element.dataset.areas.split(" "),
    text: element.textContent.toLowerCase(),
  }));
  const days = [...document.querySelectorAll(".day")];
  const output = form.querySelector("output");
  const { q, layer, type } = form.elements;

  const apply = () => {
    const words = q.value.toLowerCase().split(/\s+/).filter(Boolean);
    let shown = 0;
    for (const entry of entries) {
      const match =
        (!layer.value || entry.areas.includes(layer.value)) &&
        (!type.value || entry.type === type.value) &&
        words.every((word) => entry.text.includes(word));
      entry.element.hidden = !match;
      shown += match;
    }
    for (const day of days) day.hidden = !day.querySelector(".entry:not([hidden])");
    const all = entries.length;
    output.textContent = shown === all ? `${all} change${all === 1 ? "" : "s"}` : `${shown} of ${all} changes`;
    const query = new URLSearchParams([...new FormData(form)].filter(([, value]) => value));
    history.replaceState(null, "", `${location.pathname}${query.size ? `?${query}` : ""}${location.hash}`);
  };

  const saved = new URLSearchParams(location.search);
  for (const field of [q, layer, type]) field.value = saved.get(field.name) ?? "";
  form.hidden = false;
  form.addEventListener("input", apply);
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("reset", () => setTimeout(apply));
  apply();

  const openTarget = () => {
    const target = location.hash && document.getElementById(location.hash.slice(1));
    const details = target && target.querySelector("details");
    if (!details) return;
    if (target.hidden) form.reset();
    details.open = true;
    target.scrollIntoView();
  };
  addEventListener("hashchange", openTarget);
  openTarget();
}
