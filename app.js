// Modern Etiquette — web front end for the Blood WebAssembly module.
// The wasm module holds all 120 cards, the category data, the catalog JSON
// and the selection logic (random pick, next, previous).

const CATEGORY_COLORS = [
  "#b45309", // Meeting new people
  "#9a3412", // Dining
  "#9f1239", // Dining in a restaurant
  "#6d28d9", // Entering and exiting a building
  "#1d4ed8", // Entering and exiting a car
  "#0f766e", // Entering and exiting an elevator
  "#4d7c0f", // Smoking and vaping
  "#0369a1", // Keeping your voice down
  "#7c2d12", // When to be quiet
  "#be185d", // Reacting to outrageous clothing
  "#a16207", // Topics to discuss
  "#4338ca", // Older and younger people
  "#c026d3", // Giving and receiving compliments
  "#0e7490", // Interacting with strangers
  "#7e22ce", // Introductions
  "#15803d", // Paying the bill
  "#b91c1c", // Restaurant protocol
  "#475569", // Toilet protocol
  "#991b1b", // Responding to rude behavior
  "#3730a3", // Texting and online etiquette
  "#5b21b6", // Self-disclosure
  "#0b4f6c", // Dealing with difficult people
  "#1f4d3f", // All categories
];

const ALL = -1;
const NOT_FOUND = 0xffffffff;

const els = {
  chips: document.getElementById("chips"),
  card: document.getElementById("card"),
  categoryName: document.getElementById("card-category-name"),
  counter: document.getElementById("card-counter"),
  title: document.getElementById("card-title"),
  body: document.getElementById("card-body"),
  tip: document.getElementById("card-tip"),
  position: document.getElementById("position"),
  prev: document.getElementById("prev"),
  next: document.getElementById("next"),
  share: document.getElementById("share"),
  shareLabel: document.getElementById("share-label"),
  generate: document.getElementById("generate"),
  generateLabel: document.getElementById("generate-label"),
  generateHint: document.getElementById("generate-hint"),
  footerStats: document.getElementById("footer-stats"),
  toast: document.getElementById("toast"),
  helpOpen: document.getElementById("help-open"),
  helpDialog: document.getElementById("help-dialog"),
  helpClose: document.getElementById("help-close"),
  helpCategories: document.getElementById("help-categories"),
};

const state = {
  ex: null,
  catalog: null,
  category: ALL,
  current: 0,
  ready: false,
  toastTimer: 0,
  swapCount: 0,
};

class EtiquetteError extends Error {}

function wasmCategory() {
  // Blood uses CATEGORY_COUNT (20) to mean "all categories".
  return state.category === ALL ? state.catalog.categories.length : state.category;
}

function randomSeed() {
  const value = new Uint32Array(1);
  if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(value);
  } else {
    value[0] = Math.floor(Math.random() * 0x100000000);
  }
  return value[0] >>> 0;
}

async function loadWasm() {
  let response;
  try {
    response = await fetch("etiquette.wasm", { cache: "no-cache" });
  } catch (err) {
    throw new EtiquetteError("The WebAssembly file could not be loaded. Open this page through a web server, not directly from a file.");
  }
  if (!response.ok) {
    throw new EtiquetteError(`The WebAssembly file could not be loaded (HTTP ${response.status}).`);
  }
  let instance;
  try {
    const bytes = await response.arrayBuffer();
    ({ instance } = await WebAssembly.instantiate(bytes, {}));
  } catch (err) {
    throw new EtiquetteError("This browser could not start the WebAssembly module.");
  }
  const ex = instance.exports;
  if (typeof ex.__wasm_call_ctors === "function") ex.__wasm_call_ctors();
  if (typeof ex.blood_alloc !== "function" || typeof ex.catalog_json !== "function") {
    throw new EtiquetteError("The WebAssembly module is missing its expected exports.");
  }
  const len = ex.catalog_len() >>> 0;
  const ptr = ex.blood_alloc(len, 16) >>> 0;
  if (!ptr) throw new EtiquetteError("The WebAssembly module could not allocate memory for the catalog.");
  const written = ex.catalog_json(ptr, len) >>> 0;
  const text = new TextDecoder("utf-8").decode(new Uint8Array(ex.memory.buffer, ptr, written));
  if (typeof ex.blood_free === "function") ex.blood_free(ptr, len);
  let catalog;
  try {
    catalog = JSON.parse(text);
  } catch (err) {
    throw new EtiquetteError("The WebAssembly catalog could not be read.");
  }
  if (!catalog || !Array.isArray(catalog.categories) || !Array.isArray(catalog.cards) || !catalog.cards.length) {
    throw new EtiquetteError("The WebAssembly catalog is empty.");
  }
  return { ex, catalog };
}

function cardPosition(index) {
  const card = state.catalog.cards[index];
  if (state.category === ALL) {
    return { rank: index + 1, size: state.catalog.cards.length, label: "all categories" };
  }
  let rank = 0;
  let size = 0;
  for (let i = 0; i < state.catalog.cards.length; i += 1) {
    if (state.catalog.cards[i].category === card.category) {
      size += 1;
      if (i === index) rank = size;
    }
  }
  return { rank, size, label: state.catalog.categories[card.category].name };
}

function updateChips() {
  for (const chip of els.chips.querySelectorAll(".chip")) {
    const value = Number(chip.dataset.category);
    chip.setAttribute("aria-pressed", value === state.category ? "true" : "false");
  }
}

function updateGenerateHint() {
  if (state.category === ALL) {
    els.generateHint.textContent = `A random card from all ${state.catalog.cards.length} cards`;
  } else {
    const name = state.catalog.categories[state.category].name;
    els.generateHint.textContent = `A random card from ${name}`;
  }
}

function updateHash(index) {
  const url = new URL(window.location.href);
  url.hash = `card=${index}`;
  try {
    window.history.replaceState(null, "", url);
  } catch (err) {
    // History updates can fail on file:// pages. The card still works.
  }
}

function replayAnimation() {
  els.card.classList.remove("is-entering");
  // Force a reflow so the animation restarts on every new card.
  void els.card.offsetWidth;
  els.card.classList.add("is-entering");
}

function showCard(index, options = {}) {
  const { animate = false, updateLocation = true } = options;
  const { cards, categories } = state.catalog;
  if (!Number.isInteger(index) || index < 0 || index >= cards.length) return;
  state.current = index;
  const card = cards[index];
  const category = categories[card.category];
  const color = CATEGORY_COLORS[card.category] ?? CATEGORY_COLORS[0];
  const place = cardPosition(index);

  els.card.style.setProperty("--accent", color);
  els.categoryName.textContent = category.name;
  els.title.textContent = card.title;
  els.body.textContent = card.body;
  els.tip.textContent = card.tip;
  els.counter.textContent = `${String(place.rank).padStart(2, "0")} / ${String(place.size).padStart(2, "0")}`;
  els.position.textContent = state.category === ALL
    ? `Card ${place.rank} of ${place.size} · all categories`
    : `Card ${place.rank} of ${place.size} in ${category.name}`;
  els.card.setAttribute("aria-busy", "false");
  els.card.dataset.card = String(index);
  document.title = `${card.title} — Modern Etiquette`;

  if (animate) replayAnimation();
  if (updateLocation) updateHash(index);
}

function generateCard() {
  if (!state.ready) return;
  const seed = randomSeed();
  const index = state.ex.pick_random(wasmCategory(), state.current, seed) >>> 0;
  showCard(index, { animate: true });
  els.generate.classList.add("is-spinning");
  window.setTimeout(() => els.generate.classList.remove("is-spinning"), 480);
}

function stepCard(direction) {
  if (!state.ready) return;
  const fn = direction < 0 ? state.ex.previous_card : state.ex.next_card;
  const index = fn(wasmCategory(), state.current) >>> 0;
  showCard(index, { animate: true });
}

function selectCategory(category) {
  if (!state.ready) return;
  state.category = category;
  updateChips();
  updateGenerateHint();
  // Jump to the first card in the category, then the user can go one by one.
  const index = state.ex.next_card(wasmCategory(), NOT_FOUND) >>> 0;
  showCard(index, { animate: true });
}

function buildChips() {
  const { categories, cards } = state.catalog;
  const fragment = document.createDocumentFragment();
  const addChip = (value, label, count) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "chip";
    button.dataset.category = String(value);
    button.setAttribute("aria-pressed", "false");
    const name = document.createElement("span");
    name.textContent = label;
    const badge = document.createElement("span");
    badge.className = "chip-count";
    badge.textContent = String(count);
    badge.setAttribute("aria-hidden", "true");
    button.append(name, badge);
    button.addEventListener("click", () => selectCategory(value));
    fragment.append(button);
  };
  addChip(ALL, "All categories", cards.length);
  categories.forEach((category, index) => {
    const count = cards.filter((card) => card.category === index).length;
    addChip(index, category.name, count);
  });
  els.chips.replaceChildren(fragment);
}

function showToast(message) {
  window.clearTimeout(state.toastTimer);
  els.toast.textContent = message;
  els.toast.classList.add("is-visible");
  state.toastTimer = window.setTimeout(() => {
    els.toast.classList.remove("is-visible");
  }, 3200);
}

function legacyCopy(text) {
  const area = document.createElement("textarea");
  area.value = text;
  area.setAttribute("readonly", "");
  area.style.position = "fixed";
  area.style.top = "-1000px";
  area.style.opacity = "0";
  document.body.append(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (err) {
    ok = false;
  }
  area.remove();
  return ok;
}

async function copyText(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (err) {
      // Permission can be refused. Fall through to the legacy path.
    }
  }
  return legacyCopy(text);
}

function markShared() {
  els.share.classList.add("is-copied");
  els.shareLabel.textContent = "Shared";
  window.setTimeout(() => {
    els.share.classList.remove("is-copied");
    els.shareLabel.textContent = "Share this card";
  }, 2200);
}

async function shareCard() {
  if (!state.ready) return;
  const card = state.catalog.cards[state.current];
  const category = state.catalog.categories[card.category];
  const url = new URL(window.location.href);
  url.hash = `card=${state.current}`;
  const title = `${card.title} — Modern Etiquette`;
  const text = `${card.title}\n\n${card.body}\n\nQuick tip: ${card.tip}\n\n${category.name} · Modern Etiquette`;
  const payload = `${text}\n\n${url.href}`;

  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url: url.href });
      markShared();
      showToast("Card shared.");
      return;
    } catch (err) {
      if (err && err.name === "AbortError") return;
      // Some browsers expose share but refuse it here. Fall back to copying.
    }
  }

  const copied = await copyText(payload);
  if (copied) {
    markShared();
    showToast("Card copied. Paste it anywhere to share it.");
  } else {
    showToast("Could not copy the card. Copy the link from the address bar.");
  }
}

function showLoadError(error) {
  state.ready = false;
  els.card.classList.remove("is-entering");
  els.card.style.setProperty("--accent", "#9f1239");
  els.categoryName.textContent = "Could not load";
  els.counter.textContent = "!";
  els.title.textContent = "The cards did not load";
  els.body.textContent = error instanceof EtiquetteError
    ? error.message
    : "Something went wrong while loading the WebAssembly module. Reload the page to try again.";
  els.tip.textContent = "If you opened the page from a file, run a local web server or use the published GitHub Pages site.";
  els.position.textContent = "";
  els.prev.disabled = true;
  els.next.disabled = true;
  els.share.disabled = true;
  els.generate.disabled = true;
  els.card.setAttribute("aria-busy", "false");
}

function readRequestedCard() {
  const fromHash = /(?:^#|&)card=(\d+)/.exec(window.location.hash);
  const fromQuery = new URLSearchParams(window.location.search).get("card");
  const raw = fromHash ? fromHash[1] : fromQuery;
  if (raw === null || raw === undefined) return -1;
  const value = Number(raw);
  return Number.isInteger(value) && value >= 0 && value < state.catalog.cards.length ? value : -1;
}

function openHelp() {
  if (typeof els.helpDialog.showModal === "function") {
    els.helpDialog.showModal();
  } else {
    els.helpDialog.setAttribute("open", "");
  }
  els.helpClose.focus();
}

function fillHelpCategories() {
  els.helpCategories.textContent = state.catalog.categories.map((category) => category.name).join(" · ");
}

function wireEvents() {
  els.generate.addEventListener("click", generateCard);
  els.next.addEventListener("click", () => stepCard(1));
  els.prev.addEventListener("click", () => stepCard(-1));
  els.share.addEventListener("click", shareCard);

  els.helpOpen.addEventListener("click", openHelp);
  els.helpClose.addEventListener("click", () => els.helpDialog.close());
  els.helpDialog.addEventListener("click", (event) => {
    // A click on the dialog itself is on the backdrop, outside the content.
    if (event.target === els.helpDialog) els.helpDialog.close();
  });

  window.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      stepCard(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      stepCard(-1);
    }
  });

  window.addEventListener("hashchange", () => {
    if (!state.ready) return;
    const requested = readRequestedCard();
    if (requested >= 0 && requested !== state.current) {
      const card = state.catalog.cards[requested];
      if (state.category !== ALL && card.category !== state.category) {
        state.category = ALL;
        updateChips();
        updateGenerateHint();
      }
      showCard(requested, { animate: true, updateLocation: false });
    }
  });
}

async function init() {
  try {
    const { ex, catalog } = await loadWasm();
    state.ex = ex;
    state.catalog = catalog;
    state.ready = true;

    buildChips();
    fillHelpCategories();
    updateChips();
    updateGenerateHint();
    els.prev.disabled = false;
    els.next.disabled = false;
    els.share.disabled = false;
    els.generate.disabled = false;
    els.footerStats.textContent = `${catalog.cards.length} etiquette cards · ${catalog.categories.length} categories`;
    wireEvents();

    const requested = readRequestedCard();
    if (requested >= 0) {
      const card = catalog.cards[requested];
      state.category = card.category;
      updateChips();
      updateGenerateHint();
      showCard(requested, { animate: true });
    } else {
      const seed = randomSeed();
      const index = ex.pick_random(wasmCategory(), NOT_FOUND, seed) >>> 0;
      showCard(index, { animate: true, updateLocation: false });
    }
  } catch (err) {
    console.error(err);
    showLoadError(err);
  }
}

init();
