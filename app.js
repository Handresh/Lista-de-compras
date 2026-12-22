const legacyStorageKey = "lista-de-compras:v1";
const storageKey = "lista-de-compras:v2";
const defaultListId = "default";
const byId = (id) => document.getElementById(id);
const form = byId("add-form");
const product = byId("product");
const listSelect = byId("list-select");
const listDialog = byId("new-list-dialog");
const listForm = byId("new-list-form");
const listName = byId("list-name");
const pendingList = byId("pending-items");
const boughtList = byId("bought-items");
const historyGroups = byId("history-groups");
const navigation = document.querySelectorAll("[data-view]");
const installButton = byId("install");
const warning = byId("storage-warning");
const toast = byId("toast");
const undoButton = byId("undo");
const dayFormatter = new Intl.DateTimeFormat("es", { dateStyle: "long" });
const timeFormatter = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });

let state = initialState([]);
let undoChange;
let installPrompt;

function initialState(items) {
  return {
    selectedId: defaultListId,
    lists: [{ id: defaultListId, name: "Mi lista de compras", items }],
  };
}

function validItems(items) {
  return Array.isArray(items) && items.every((item) =>
    item && typeof item.id === "string" && typeof item.name === "string" &&
    Number.isFinite(item.createdAt) && (item.boughtAt === null || Number.isFinite(item.boughtAt)) &&
    typeof item.archived === "boolean"
  );
}

function readState() {
  const raw = localStorage.getItem(storageKey);
  if (raw === null) {
    const legacy = JSON.parse(localStorage.getItem(legacyStorageKey) ?? "[]");
    if (!validItems(legacy)) throw new Error("Datos guardados inválidos");
    return initialState(legacy);
  }
  const saved = JSON.parse(raw);
  if (!saved || !Array.isArray(saved.lists) || !saved.lists.every((list) =>
    list && typeof list.id === "string" && typeof list.name === "string" && validItems(list.items)
  ) || !saved.lists.some((list) => list.id === saved.selectedId)) {
    throw new Error("Datos guardados inválidos");
  }
  return saved;
}

function selectedList() {
  return state.lists.find((list) => list.id === state.selectedId);
}

function showStorageWarning() {
  const alert = listDialog.open ? byId("new-list-error") : warning;
  alert.textContent = "No se pudieron guardar o leer tus listas. Revisa el almacenamiento del navegador y vuelve a intentarlo.";
  alert.hidden = false;
}

function refresh() {
  try {
    state = readState();
    warning.hidden = true;
    render();
  } catch {
    showStorageWarning();
  }
}

async function update(change) {
  const commit = () => {
    const current = readState();
    const next = change(current);
    localStorage.setItem(storageKey, JSON.stringify(next));
    state = next;
  };
  try {
    if (navigator.locks) {
      await navigator.locks.request(storageKey, commit);
    } else {
      commit();
    }
  } catch {
    showStorageWarning();
    return false;
  }
  warning.hidden = true;
  render();
  return true;
}

function updateItems(listId, change) {
  return update((current) => ({
    ...current,
    lists: current.lists.map((list) =>
      list.id === listId ? { ...list, items: change(list.items) } : list
    ),
  }));
}

function renderItem(item, listId) {
  const row = byId("item-template").content.firstElementChild.cloneNode(true);
  const toggle = row.querySelector(".item-toggle");
  const remove = row.querySelector(".remove");
  const bought = item.boughtAt !== null;
  row.querySelector(".item-name").textContent = item.name;
  toggle.setAttribute("aria-label", bought
    ? `Volver a poner ${item.name} en pendientes`
    : `Marcar ${item.name} como comprado`);
  toggle.addEventListener("click", () => toggleItem(item, row, listId));
  remove.hidden = bought;
  remove.setAttribute("aria-label", `Quitar ${item.name}`);
  remove.addEventListener("click", () => removeItem(item, row, listId));
  return row;
}

function focusAfterChange(row) {
  const list = row.parentElement;
  const index = Array.from(list.children).indexOf(row);
  return () => {
    const replacement = list.children[index] ?? list.children[index - 1];
    (replacement?.querySelector(".item-toggle") ?? product).focus();
  };
}

async function toggleItem(item, row, listId) {
  const restoreFocus = focusAfterChange(row);
  const boughtAt = item.boughtAt === null ? Date.now() : null;
  if (await updateItems(listId, (current) => current.map((entry) =>
    entry.id === item.id && !entry.archived && entry.boughtAt === item.boughtAt
      ? { ...entry, boughtAt }
      : entry
  ))) {
    if (state.selectedId === listId) restoreFocus();
    notify(boughtAt === null ? "Producto devuelto a pendientes." : "Producto marcado como comprado.");
  }
}

async function removeItem(item, row, listId) {
  const restoreFocus = focusAfterChange(row);
  if (await updateItems(listId, (current) => current.filter((entry) => entry.id !== item.id || entry.boughtAt !== null))) {
    if (state.selectedId === listId) restoreFocus();
    notify("Producto quitado de la lista.", () => updateItems(listId, (current) => current.some((entry) => entry.id === item.id)
      ? current
      : [...current, item]));
  }
}

function renderHistory(items) {
  const groups = new Map();
  const ordered = items.filter((item) => item.boughtAt !== null).sort((a, b) => b.boughtAt - a.boughtAt);
  for (const item of ordered) {
    const label = dayFormatter.format(item.boughtAt);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }

  const sections = [...groups].map(([day, group]) => {
    const section = byId("history-template").content.firstElementChild.cloneNode(true);
    section.querySelector("h2").textContent = day;
    section.querySelector(".count").textContent = group.length;
    const list = section.querySelector("ul");
    for (const item of group) {
      const row = document.createElement("li");
      const name = document.createElement("span");
      const time = document.createElement("time");
      row.className = "history-item";
      name.textContent = item.name;
      time.dateTime = new Date(item.boughtAt).toISOString();
      time.textContent = timeFormatter.format(item.boughtAt);
      row.append(name, time);
      list.append(row);
    }
    return section;
  });
  historyGroups.replaceChildren(...sections);
  byId("history-empty").hidden = sections.length > 0;
}

function render() {
  const list = selectedList();
  listSelect.replaceChildren(...state.lists.map((entry) => new Option(entry.name, entry.id)));
  listSelect.value = list.id;
  byId("list-title").textContent = list.name;
  byId("history-list-name").textContent = list.name;
  const active = list.items.filter((item) => !item.archived);
  const pending = active.filter((item) => item.boughtAt === null).sort((a, b) => a.createdAt - b.createdAt);
  const bought = active.filter((item) => item.boughtAt !== null).sort((a, b) => b.boughtAt - a.boughtAt);
  const percent = active.length ? Math.round(100 * bought.length / active.length) : 0;

  pendingList.replaceChildren(...pending.map((item) => renderItem(item, list.id)));
  boughtList.replaceChildren(...bought.map((item) => renderItem(item, list.id)));
  byId("pending-count").textContent = pending.length;
  byId("bought-count").textContent = bought.length;
  byId("pending-empty").hidden = pending.length > 0;
  byId("bought-empty").hidden = bought.length > 0;
  byId("finish-area").hidden = bought.length === 0;
  byId("progress-ring").style.setProperty("--progress", `${percent}%`);
  byId("progress-value").textContent = `${percent}%`;
  byId("progress-description").textContent = active.length
    ? `${bought.length} de ${active.length} ${active.length === 1 ? "producto comprado" : "productos comprados"}`
    : "Agrega lo que necesitas comprar.";
  if (!byId("history-view").hidden) renderHistory(list.items);
}

function notify(message, undo) {
  undoChange = undo;
  undoButton.hidden = !undo;
  byId("toast-text").textContent = message;
  byId("announcement").textContent = message;
  toast.hidden = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = product.value.trim();
  if (!name) {
    product.setCustomValidity("Escribe el nombre de un producto.");
    product.reportValidity();
    return;
  }

  const listId = state.selectedId;
  const value = product.value;
  const item = { id: crypto.randomUUID(), name, createdAt: Date.now(), boughtAt: null, archived: false };
  if (await updateItems(listId, (current) => [...current, item])) {
    if (product.value === value) form.reset();
    if (state.selectedId === listId) product.focus();
    notify("Producto agregado.");
  }
});
product.addEventListener("input", () => product.setCustomValidity(""));

byId("finish").addEventListener("click", async () => {
  const { id: listId, items } = selectedList();
  const selected = new Set(items.filter((item) => !item.archived && item.boughtAt !== null).map((item) => item.id));
  if (await updateItems(listId, (current) => current.map((item) =>
    selected.has(item.id) && item.boughtAt !== null ? { ...item, archived: true } : item
  ))) {
    if (state.selectedId === listId) product.focus();
    notify("Productos archivados en el historial.", () => updateItems(listId, (current) => current.map((item) =>
      selected.has(item.id) ? { ...item, archived: false } : item
    )));
  }
});

undoButton.addEventListener("click", async () => {
  if (!undoChange || undoButton.disabled) return;
  undoButton.disabled = true;
  try {
    if (await undoChange()) {
      notify("Cambio deshecho.");
      document.querySelector('[data-view][aria-pressed="true"]').focus();
    }
  } finally {
    undoButton.disabled = false;
  }
});

byId("dismiss").addEventListener("click", () => {
  toast.hidden = true;
  undoChange = undefined;
  document.querySelector('[data-view][aria-pressed="true"]').focus();
});

function showView(view) {
  const showList = view === "list";
  byId("list-view").hidden = !showList;
  byId("history-view").hidden = showList;
  for (const tab of navigation) tab.setAttribute("aria-pressed", String(tab.dataset.view === view));
  if (!showList) renderHistory(selectedList().items);
}

for (const button of navigation) {
  button.addEventListener("click", () => showView(button.dataset.view));
}

listSelect.addEventListener("change", async () => {
  const selectedId = listSelect.value;
  if (!await update((current) => current.lists.some((list) => list.id === selectedId)
    ? { ...current, selectedId }
    : current)) {
    listSelect.value = state.selectedId;
  }
});

byId("new-list").addEventListener("click", () => {
  listForm.reset();
  listName.setCustomValidity("");
  byId("new-list-error").hidden = true;
  listDialog.showModal();
});
byId("cancel-new-list").addEventListener("click", () => listDialog.close());
listName.addEventListener("input", () => listName.setCustomValidity(""));

listForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = listName.value.trim();
  if (!name) {
    listName.setCustomValidity("Escribe el nombre de la lista.");
    listName.reportValidity();
    return;
  }

  const submit = listForm.querySelector('[type="submit"]');
  if (submit.disabled) return;
  submit.disabled = true;
  const list = { id: crypto.randomUUID(), name, items: [] };
  try {
    if (await update((current) => ({ selectedId: list.id, lists: [...current.lists, list] }))) {
      listDialog.close();
      showView("list");
      product.focus();
      notify("Lista creada.");
    }
  } finally {
    submit.disabled = false;
  }
});

window.addEventListener("storage", (event) => {
  if (event.key === storageKey || event.key === legacyStorageKey || event.key === null) refresh();
});

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  installPrompt = event;
  installButton.hidden = false;
});
window.addEventListener("appinstalled", () => {
  installPrompt = undefined;
  installButton.hidden = true;
});
installButton.addEventListener("click", async () => {
  if (!installPrompt) return;
  try {
    await installPrompt.prompt();
  } catch {
    notify("Abre el menú del navegador para instalar la aplicación.");
  } finally {
    installPrompt = undefined;
    installButton.hidden = true;
  }
});

refresh();
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {
    notify("El modo sin conexión no está disponible.");
  });
}
