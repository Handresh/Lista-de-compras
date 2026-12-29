import {
  CATEGORIES,
  clearArchivedInItems,
  createItem,
  createList,
  editItemInItems,
  groupHistory,
  initialState,
  legacyStorageKey,
  nextThemeMode,
  parseImportPayload,
  parseStoredState,
  removeItemInItems,
  removeListFromState,
  renameListInState,
  restoreItemInItems,
  restoreItemsInItems,
  restoreListInState,
  splitListItems,
  storageKey,
  themeStorageKey,
  toggleItemInItems,
  updateItemsInState,
} from "./core.js";

const byId = (id) => document.getElementById(id);
const form = byId("add-form");
const product = byId("product");
const quantityInput = byId("quantity");
const categorySelect = byId("category");
const listSelect = byId("list-select");
const listDialog = byId("list-dialog");
const listForm = byId("list-form");
const listName = byId("list-name");
const editItemDialog = byId("edit-item-dialog");
const editItemForm = byId("edit-item-form");
const editItemName = byId("edit-item-name");
const editItemQuantity = byId("edit-item-quantity");
const editItemCategory = byId("edit-item-category");
const backupDialog = byId("backup-dialog");
const importInput = byId("import-backup");
const confirmDialog = byId("confirm-dialog");
const confirmAccept = byId("confirm-accept");
const pendingList = byId("pending-items");
const boughtList = byId("bought-items");
const historyGroups = byId("history-groups");
const navigation = document.querySelectorAll("[data-view]");
const installButton = byId("install");
const warning = byId("storage-warning");
const resetStorageButton = byId("reset-storage");
const themeButton = byId("theme-toggle");
const toast = byId("toast");
const undoButton = byId("undo");
const dayFormatter = new Intl.DateTimeFormat("es", { dateStyle: "long" });
const timeFormatter = new Intl.DateTimeFormat("es", { hour: "2-digit", minute: "2-digit" });
const darkQuery = window.matchMedia?.("(prefers-color-scheme: dark)");

let state = initialState([]);
let toastAction;
let toastTimer;
let installPrompt;
let listDialogMode = "create";
let editingTarget;
let pendingConfirm;
let themeMode = "system";

function populateCategories(select) {
  for (const category of CATEGORIES) {
    select.append(new Option(category, category));
  }
}

function readThemeMode() {
  try {
    const saved = localStorage.getItem(themeStorageKey);
    return saved === "light" || saved === "dark" ? saved : "system";
  } catch {
    return "system";
  }
}

function applyTheme(mode) {
  themeMode = mode;
  if (mode === "system") {
    delete document.documentElement.dataset.theme;
  } else {
    document.documentElement.dataset.theme = mode;
  }
  const labels = { system: "sistema", dark: "oscuro", light: "claro" };
  const label = `Tema: ${labels[mode]}`;
  themeButton.setAttribute("aria-label", `Cambiar tema (${label})`);
  themeButton.title = label;

  const isDark = mode === "dark" || (mode === "system" && Boolean(darkQuery?.matches));
  const color = isDark ? "#14111f" : "#f8f7fc";
  for (const meta of document.querySelectorAll('meta[name="theme-color"]')) {
    meta.content = color;
  }
}

function cycleTheme() {
  const next = nextThemeMode(themeMode);
  try {
    if (next === "system") {
      localStorage.removeItem(themeStorageKey);
    } else {
      localStorage.setItem(themeStorageKey, next);
    }
  } catch {
    // Apply theme in memory even if storage is unavailable.
  }
  applyTheme(next);
}

function readState() {
  return parseStoredState(localStorage.getItem(storageKey), localStorage.getItem(legacyStorageKey));
}

function selectedList() {
  return state.lists.find((list) => list.id === state.selectedId);
}

function showStorageWarning(isCorrupt = false) {
  const message = isCorrupt
    ? "Los datos guardados están dañados o no son válidos. Puedes restablecer la app para empezar de nuevo."
    : "No se pudieron guardar o leer tus listas. Revisa el almacenamiento del navegador y vuelve a intentarlo.";
  byId("storage-warning-text").textContent = message;
  resetStorageButton.hidden = !isCorrupt;
  warning.hidden = false;
  if (listDialog.open) {
    const dialogError = byId("list-dialog-error");
    dialogError.textContent = message;
    dialogError.hidden = false;
  }
}

function clearStorageWarnings() {
  warning.hidden = true;
  resetStorageButton.hidden = true;
  byId("list-dialog-error").hidden = true;
}

function isCorruptError(error) {
  return error instanceof SyntaxError || error?.message === "Datos guardados inválidos";
}

function refresh() {
  try {
    state = readState();
    clearStorageWarnings();
    render();
  } catch (error) {
    showStorageWarning(isCorruptError(error));
  }
}

async function runWithLock(commit) {
  if (navigator.locks) {
    await navigator.locks.request(storageKey, commit);
  } else {
    commit();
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
    await runWithLock(commit);
  } catch (error) {
    showStorageWarning(isCorruptError(error));
    return false;
  }
  clearStorageWarnings();
  render();
  return true;
}

async function replaceStateDirect(nextState) {
  const commit = () => {
    localStorage.removeItem(legacyStorageKey);
    localStorage.setItem(storageKey, JSON.stringify(nextState));
    state = nextState;
  };
  try {
    await runWithLock(commit);
  } catch (error) {
    showStorageWarning(isCorruptError(error));
    return false;
  }
  clearStorageWarnings();
  render();
  return true;
}

function updateItems(listId, change) {
  return update((current) => updateItemsInState(current, listId, change));
}

function clearToast() {
  clearTimeout(toastTimer);
  toastTimer = undefined;
  toast.hidden = true;
  toastAction = undefined;
  undoButton.textContent = "Deshacer";
}

function notify(message, action) {
  clearTimeout(toastTimer);
  toastTimer = undefined;
  const label = typeof action === "function" ? "Deshacer" : action?.label;
  const handler = typeof action === "function" ? action : action?.onClick;
  const doneMessage = typeof action === "function"
    ? () => "Cambio deshecho."
    : action?.doneMessage;
  toastAction = handler ? { handler, doneMessage } : undefined;
  undoButton.hidden = !handler;
  if (label) undoButton.textContent = label;
  byId("toast-text").textContent = message;
  byId("announcement").textContent = message;
  toast.hidden = false;
  if (!handler) {
    toastTimer = setTimeout(() => {
      if (!toastAction && !toast.contains(document.activeElement)) {
        clearToast();
      }
    }, 4500);
  }
}

function notifyUndo(message, listId, listTitle, onUndo) {
  notify(message, {
    label: "Deshacer",
    onClick: onUndo,
    doneMessage: () => (state.selectedId === listId
      ? "Cambio deshecho."
      : `Cambio deshecho en «${listTitle}».`),
  });
}

function fillItemMeta(container, item) {
  container.replaceChildren();
  const hasQty = Boolean(item.quantity);
  const hasCat = Boolean(item.category);
  if (hasQty) {
    const qty = document.createElement("span");
    qty.className = "badge";
    qty.textContent = item.quantity;
    container.append(qty);
  }
  if (hasCat) {
    const cat = document.createElement("span");
    cat.className = "badge badge-category";
    cat.textContent = item.category;
    container.append(cat);
  }
  container.hidden = !hasQty && !hasCat;
}

function renderItem(item, listId, listTitle) {
  const row = byId("item-template").content.firstElementChild.cloneNode(true);
  const toggle = row.querySelector(".item-toggle");
  const edit = row.querySelector(".edit");
  const remove = row.querySelector(".remove");
  const bought = item.boughtAt !== null;
  row.querySelector(".item-name").textContent = item.name;
  fillItemMeta(row.querySelector(".item-meta"), item);
  toggle.setAttribute("aria-label", bought
    ? `Volver a poner ${item.name} en pendientes`
    : `Marcar ${item.name} como comprado`);
  toggle.addEventListener("click", () => toggleItem(item, row, listId, listTitle));
  edit.setAttribute("aria-label", `Editar ${item.name}`);
  edit.addEventListener("click", () => openEditItemDialog(item, listId));
  remove.setAttribute("aria-label", `Quitar ${item.name}`);
  remove.addEventListener("click", () => removeItem(item, row, listId, listTitle));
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

async function toggleItem(item, row, listId, listTitle) {
  const restoreFocus = focusAfterChange(row);
  const prevBoughtAt = item.boughtAt;
  const nextBoughtAt = prevBoughtAt === null ? Date.now() : null;
  if (await updateItems(listId, (current) => toggleItemInItems(current, item.id, prevBoughtAt, nextBoughtAt))) {
    if (state.selectedId === listId) restoreFocus();
    notifyUndo(
      nextBoughtAt === null ? "Producto devuelto a pendientes." : "Producto marcado como comprado.",
      listId,
      listTitle,
      () => updateItems(listId, (current) => toggleItemInItems(current, item.id, nextBoughtAt, prevBoughtAt))
    );
  }
}

async function removeItem(item, row, listId, listTitle) {
  const restoreFocus = focusAfterChange(row);
  if (await updateItems(listId, (current) => removeItemInItems(current, item.id))) {
    if (state.selectedId === listId) restoreFocus();
    notifyUndo(
      "Producto quitado de la lista.",
      listId,
      listTitle,
      () => updateItems(listId, (current) => restoreItemInItems(current, item))
    );
  }
}

async function removeHistoryItem(item, listId, listTitle) {
  if (await updateItems(listId, (current) => removeItemInItems(current, item.id))) {
    notifyUndo(
      "Producto eliminado del historial.",
      listId,
      listTitle,
      () => updateItems(listId, (current) => restoreItemInItems(current, item))
    );
  }
}

function renderHistory(list) {
  const groups = groupHistory(list.items, dayFormatter);
  const hasArchived = list.items.some((item) => item.archived);
  byId("clear-history").hidden = !hasArchived;

  const sections = groups.map(([day, group]) => {
    const section = byId("history-template").content.firstElementChild.cloneNode(true);
    section.querySelector("h2").textContent = day;
    section.querySelector(".count").textContent = group.length;
    const ul = section.querySelector("ul");
    for (const item of group) {
      const row = document.createElement("li");
      const main = document.createElement("div");
      const name = document.createElement("span");
      const meta = document.createElement("span");
      const time = document.createElement("time");
      const remove = document.createElement("button");
      const icon = document.createElement("span");

      row.className = "history-item";
      main.className = "history-main";
      name.textContent = item.name;
      meta.className = "item-meta";
      fillItemMeta(meta, item);
      main.append(name, meta);

      time.dateTime = new Date(item.boughtAt).toISOString();
      time.textContent = timeFormatter.format(item.boughtAt);

      remove.type = "button";
      remove.className = "icon-button icon-button-danger remove";
      remove.setAttribute("aria-label", `Eliminar ${item.name} del historial`);
      icon.className = "icon icon-cross";
      icon.setAttribute("aria-hidden", "true");
      remove.append(icon);
      remove.addEventListener("click", () => removeHistoryItem(item, list.id, list.name));

      row.append(main, time, remove);
      ul.append(row);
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
  byId("delete-list").disabled = state.lists.length <= 1;
  byId("list-title").textContent = list.name;
  byId("history-list-name").textContent = list.name;

  const { active, pending, bought, percent } = splitListItems(list.items);
  pendingList.replaceChildren(...pending.map((item) => renderItem(item, list.id, list.name)));
  boughtList.replaceChildren(...bought.map((item) => renderItem(item, list.id, list.name)));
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

  if (!byId("history-view").hidden) renderHistory(list);
}

function openConfirm({ title, message, confirmLabel = "Confirmar", danger = false, onConfirm }) {
  pendingConfirm = onConfirm;
  byId("confirm-title").textContent = title;
  byId("confirm-message").textContent = message;
  confirmAccept.textContent = confirmLabel;
  confirmAccept.className = danger ? "button button-danger" : "button button-primary";
  confirmDialog.showModal();
}

function openListDialog(mode) {
  listDialogMode = mode;
  listForm.reset();
  listName.setCustomValidity("");
  byId("list-dialog-error").hidden = true;
  if (mode === "rename") {
    byId("list-dialog-title").textContent = "Renombrar lista";
    byId("submit-list-dialog").textContent = "Guardar";
    listName.value = selectedList().name;
  } else {
    byId("list-dialog-title").textContent = "Nueva lista";
    byId("submit-list-dialog").textContent = "Crear lista";
  }
  listDialog.showModal();
  listName.select();
}

function openEditItemDialog(item, listId) {
  editingTarget = { id: item.id, listId };
  editItemName.value = item.name;
  editItemName.setCustomValidity("");
  editItemQuantity.value = item.quantity ?? "";
  editItemCategory.value = item.category ?? "";
  editItemDialog.showModal();
  editItemName.select();
}

function showView(view) {
  const showList = view === "list";
  byId("list-view").hidden = !showList;
  byId("history-view").hidden = showList;
  for (const tab of navigation) tab.setAttribute("aria-pressed", String(tab.dataset.view === view));
  if (!showList) renderHistory(selectedList());
}

function exportBackup() {
  const stamp = new Date().toISOString().slice(0, 10);
  const payload = JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), ...state }, null, 2);
  const blob = new Blob([payload], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `lista-de-compras-${stamp}.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  notify("Respaldo exportado.");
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
  const item = createItem(name, {
    quantity: quantityInput.value,
    category: categorySelect.value,
  });
  if (await updateItems(listId, (current) => [...current, item])) {
    if (product.value === value) form.reset();
    if (state.selectedId === listId) product.focus();
    notify("Producto agregado.");
  }
});
product.addEventListener("input", () => product.setCustomValidity(""));

byId("finish").addEventListener("click", async () => {
  const { id: listId, name: listTitle, items } = selectedList();
  const selected = new Set(items.filter((item) => !item.archived && item.boughtAt !== null).map((item) => item.id));
  if (await updateItems(listId, (current) => current.map((item) =>
    selected.has(item.id) && item.boughtAt !== null ? { ...item, archived: true } : item
  ))) {
    if (state.selectedId === listId) product.focus();
    notifyUndo(
      "Productos archivados en el historial.",
      listId,
      listTitle,
      () => updateItems(listId, (current) => current.map((item) =>
        selected.has(item.id) ? { ...item, archived: false } : item
      ))
    );
  }
});

byId("clear-history").addEventListener("click", () => {
  const { id: listId, name: listTitle, items } = selectedList();
  const archived = items.filter((item) => item.archived);
  if (archived.length === 0) return;
  openConfirm({
    title: "Borrar historial archivado",
    message: `Se eliminarán ${archived.length} ${archived.length === 1 ? "compra archivada" : "compras archivadas"} de «${listTitle}».`,
    confirmLabel: "Borrar",
    danger: true,
    onConfirm: async () => {
      if (await updateItems(listId, clearArchivedInItems)) {
        notifyUndo(
          "Historial archivado eliminado.",
          listId,
          listTitle,
          () => updateItems(listId, (current) => restoreItemsInItems(current, archived))
        );
      }
    },
  });
});

undoButton.addEventListener("click", async () => {
  if (!toastAction || undoButton.disabled) return;
  const { handler, doneMessage } = toastAction;
  undoButton.disabled = true;
  try {
    if (await handler() && doneMessage) {
      notify(doneMessage());
      document.querySelector('[data-view][aria-pressed="true"]').focus();
    }
  } finally {
    undoButton.disabled = false;
  }
});

byId("dismiss").addEventListener("click", () => {
  clearToast();
  document.querySelector('[data-view][aria-pressed="true"]').focus();
});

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

byId("new-list").addEventListener("click", () => openListDialog("create"));
byId("rename-list").addEventListener("click", () => openListDialog("rename"));
byId("cancel-list-dialog").addEventListener("click", () => listDialog.close());
listName.addEventListener("input", () => listName.setCustomValidity(""));

listForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const name = listName.value.trim();
  if (!name) {
    listName.setCustomValidity("Escribe el nombre de la lista.");
    listName.reportValidity();
    return;
  }

  const submit = byId("submit-list-dialog");
  if (submit.disabled) return;
  submit.disabled = true;
  try {
    if (listDialogMode === "rename") {
      const targetId = state.selectedId;
      if (await update((current) => renameListInState(current, targetId, name))) {
        listDialog.close();
        notify("Lista renombrada.");
      }
    } else {
      const list = createList(name);
      if (await update((current) => ({ selectedId: list.id, lists: [...current.lists, list] }))) {
        listDialog.close();
        showView("list");
        product.focus();
        notify("Lista creada.");
      }
    }
  } finally {
    submit.disabled = false;
  }
});

byId("delete-list").addEventListener("click", () => {
  if (state.lists.length <= 1) return;
  const target = selectedList();
  const index = state.lists.findIndex((list) => list.id === target.id);
  const previousSelectedId = state.selectedId;
  openConfirm({
    title: "Eliminar lista",
    message: `Se eliminará «${target.name}» junto con sus productos e historial.`,
    confirmLabel: "Eliminar",
    danger: true,
    onConfirm: async () => {
      if (await update((current) => removeListFromState(current, target.id))) {
        notify(`Lista «${target.name}» eliminada.`, {
          label: "Deshacer",
          onClick: () => update((current) => restoreListInState(current, target, index, previousSelectedId)),
          doneMessage: () => `Lista «${target.name}» restaurada.`,
        });
      }
    },
  });
});

byId("cancel-edit-item").addEventListener("click", () => editItemDialog.close());
editItemName.addEventListener("input", () => editItemName.setCustomValidity(""));

editItemForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!editingTarget) return;
  const name = editItemName.value.trim();
  if (!name) {
    editItemName.setCustomValidity("Escribe el nombre del producto.");
    editItemName.reportValidity();
    return;
  }
  const { id, listId } = editingTarget;
  const patch = {
    name,
    quantity: editItemQuantity.value,
    category: editItemCategory.value,
  };
  if (await updateItems(listId, (current) => editItemInItems(current, id, patch))) {
    editItemDialog.close();
    notify("Producto actualizado.");
  }
});

byId("backup-open").addEventListener("click", () => {
  byId("backup-error").hidden = true;
  backupDialog.showModal();
});
byId("close-backup").addEventListener("click", () => backupDialog.close());
byId("export-backup").addEventListener("click", exportBackup);
byId("import-backup-trigger").addEventListener("click", () => {
  importInput.value = "";
  importInput.click();
});

importInput.addEventListener("change", async () => {
  const file = importInput.files?.[0];
  if (!file) return;
  const errorEl = byId("backup-error");
  try {
    const nextState = parseImportPayload(await file.text());
    errorEl.hidden = true;
    backupDialog.close();
    const listCount = nextState.lists.length;
    const itemCount = nextState.lists.reduce((sum, list) => sum + list.items.length, 0);
    const previousState = state;
    openConfirm({
      title: "Importar respaldo",
      message: `Se reemplazarán tus datos actuales por ${listCount} ${listCount === 1 ? "lista" : "listas"} y ${itemCount} ${itemCount === 1 ? "producto" : "productos"}.`,
      confirmLabel: "Importar",
      onConfirm: async () => {
        if (await replaceStateDirect(nextState)) {
          notify("Respaldo importado.", {
            label: "Deshacer",
            onClick: () => replaceStateDirect(previousState),
            doneMessage: () => "Datos anteriores restaurados.",
          });
        }
      },
    });
  } catch {
    errorEl.textContent = "El archivo no es un respaldo JSON válido.";
    errorEl.hidden = false;
  }
});

resetStorageButton.addEventListener("click", () => {
  openConfirm({
    title: "Restablecer datos",
    message: "Se borrarán los datos dañados del navegador y se creará una lista vacía nueva.",
    confirmLabel: "Restablecer",
    danger: true,
    onConfirm: async () => {
      if (await replaceStateDirect(initialState([]))) {
        showView("list");
        notify("Datos restablecidos.");
      }
    },
  });
});

byId("confirm-cancel").addEventListener("click", () => {
  pendingConfirm = undefined;
  confirmDialog.close();
});
confirmAccept.addEventListener("click", async () => {
  const action = pendingConfirm;
  pendingConfirm = undefined;
  confirmDialog.close();
  if (action) await action();
});

themeButton.addEventListener("click", cycleTheme);
darkQuery?.addEventListener("change", () => {
  if (themeMode === "system") applyTheme("system");
});

window.addEventListener("storage", (event) => {
  if (event.key === themeStorageKey || event.key === null) applyTheme(readThemeMode());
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

populateCategories(categorySelect);
populateCategories(editItemCategory);
applyTheme(readThemeMode());
refresh();

if ("serviceWorker" in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let notifiedUpdate = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!hadController || notifiedUpdate) return;
    notifiedUpdate = true;
    notify("Hay una nueva versión disponible.", {
      label: "Actualizar",
      onClick: () => location.reload(),
    });
  });
  navigator.serviceWorker.register("./sw.js").catch(() => {
    notify("El modo sin conexión no está disponible.");
  });
}
