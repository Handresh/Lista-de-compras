export const legacyStorageKey = "lista-de-compras:v1";
export const storageKey = "lista-de-compras:v2";
export const themeStorageKey = "lista-de-compras:theme";
export const defaultListId = "default";

export const CATEGORIES = [
  "Frutas y verduras",
  "Lácteos",
  "Panadería",
  "Carnes",
  "Despensa",
  "Bebidas",
  "Limpieza",
  "Otros",
];

export function createId(cryptoObj = globalThis.crypto) {
  if (cryptoObj && typeof cryptoObj.randomUUID === "function") {
    return cryptoObj.randomUUID();
  }
  if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
    const bytes = cryptoObj.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}`;
}

export function initialState(items = []) {
  return {
    selectedId: defaultListId,
    lists: [{ id: defaultListId, name: "Mi lista de compras", items }],
  };
}

export function validItem(item) {
  return Boolean(
    item &&
    typeof item.id === "string" &&
    item.id.length > 0 &&
    typeof item.name === "string" &&
    item.name.trim().length > 0 &&
    Number.isFinite(item.createdAt) &&
    (item.boughtAt === null || Number.isFinite(item.boughtAt)) &&
    typeof item.archived === "boolean" &&
    (item.quantity === undefined || typeof item.quantity === "string") &&
    (item.category === undefined || typeof item.category === "string")
  );
}

export function validItems(items) {
  if (!Array.isArray(items) || !items.every(validItem)) return false;
  return new Set(items.map((item) => item.id)).size === items.length;
}

export function validateState(saved) {
  if (!saved || !Array.isArray(saved.lists) || saved.lists.length === 0) {
    throw new Error("Datos guardados inválidos");
  }
  const seenIds = new Set();
  for (const list of saved.lists) {
    if (
      !list ||
      typeof list.id !== "string" ||
      list.id.length === 0 ||
      seenIds.has(list.id) ||
      typeof list.name !== "string" ||
      list.name.trim().length === 0 ||
      !validItems(list.items)
    ) {
      throw new Error("Datos guardados inválidos");
    }
    seenIds.add(list.id);
  }
  if (!seenIds.has(saved.selectedId)) {
    throw new Error("Datos guardados inválidos");
  }
  return {
    selectedId: saved.selectedId,
    lists: saved.lists.map((list) => ({
      id: list.id,
      name: list.name,
      items: list.items.map((item) => ({
        id: item.id,
        name: item.name,
        quantity: item.quantity ?? "",
        category: item.category ?? "",
        createdAt: item.createdAt,
        boughtAt: item.boughtAt,
        archived: item.archived,
      })),
    })),
  };
}

export function parseStoredState(rawV2, rawV1) {
  if (rawV2 === null || rawV2 === undefined) {
    const legacy = JSON.parse(rawV1 ?? "[]");
    if (!validItems(legacy)) throw new Error("Datos guardados inválidos");
    return validateState(initialState(legacy));
  }
  return validateState(JSON.parse(rawV2));
}

export function parseImportPayload(text) {
  const parsed = JSON.parse(text);
  if (Array.isArray(parsed)) {
    if (!validItems(parsed)) throw new Error("Archivo de respaldo inválido");
    return validateState(initialState(parsed));
  }
  return validateState(parsed);
}

export function createItem(name, { quantity = "", category = "", now = Date.now(), id = createId() } = {}) {
  return {
    id,
    name: name.trim(),
    quantity: quantity.trim(),
    category: category.trim(),
    createdAt: now,
    boughtAt: null,
    archived: false,
  };
}

export function createList(name, id = createId()) {
  return { id, name: name.trim(), items: [] };
}

export function splitListItems(items) {
  const active = items.filter((item) => !item.archived);
  const pending = active.filter((item) => item.boughtAt === null).sort((a, b) => a.createdAt - b.createdAt);
  const bought = active.filter((item) => item.boughtAt !== null).sort((a, b) => b.boughtAt - a.boughtAt);
  const percent = active.length ? Math.round((100 * bought.length) / active.length) : 0;
  return { active, pending, bought, percent };
}

export function groupHistory(items, dayFormatter) {
  const groups = new Map();
  const ordered = items.filter((item) => item.boughtAt !== null).sort((a, b) => b.boughtAt - a.boughtAt);
  for (const item of ordered) {
    const label = dayFormatter.format(item.boughtAt);
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  return [...groups];
}

export function updateItemsInState(state, listId, change) {
  return {
    ...state,
    lists: state.lists.map((list) =>
      list.id === listId ? { ...list, items: change(list.items) } : list
    ),
  };
}

export function toggleItemInItems(items, itemId, expectedBoughtAt, nextBoughtAt) {
  return items.map((entry) =>
    entry.id === itemId && !entry.archived && entry.boughtAt === expectedBoughtAt
      ? { ...entry, boughtAt: nextBoughtAt }
      : entry
  );
}

export function editItemInItems(items, itemId, patch) {
  return items.map((entry) =>
    entry.id === itemId
      ? {
          ...entry,
          name: patch.name !== undefined ? patch.name.trim() : entry.name,
          quantity: patch.quantity !== undefined ? patch.quantity.trim() : (entry.quantity ?? ""),
          category: patch.category !== undefined ? patch.category.trim() : (entry.category ?? ""),
        }
      : entry
  );
}

export function removeItemInItems(items, itemId) {
  return items.filter((entry) => entry.id !== itemId);
}

export function restoreItemInItems(items, item) {
  return items.some((entry) => entry.id === item.id) ? items : [...items, item];
}

export function restoreItemsInItems(items, restored) {
  const existing = new Set(items.map((entry) => entry.id));
  const missing = restored.filter((entry) => !existing.has(entry.id));
  return missing.length ? [...items, ...missing] : items;
}

export function renameListInState(state, listId, name) {
  const trimmed = name.trim();
  if (!trimmed) return state;
  return {
    ...state,
    lists: state.lists.map((list) =>
      list.id === listId ? { ...list, name: trimmed } : list
    ),
  };
}

export function removeListFromState(state, listId) {
  if (state.lists.length <= 1) return state;
  const index = state.lists.findIndex((list) => list.id === listId);
  if (index === -1) return state;
  const lists = state.lists.filter((list) => list.id !== listId);
  const selectedId = state.selectedId === listId
    ? lists[Math.min(index, lists.length - 1)].id
    : state.selectedId;
  return { selectedId, lists };
}

export function restoreListInState(state, list, index, selectedId) {
  if (state.lists.some((entry) => entry.id === list.id)) return state;
  const lists = [...state.lists];
  lists.splice(Math.max(0, Math.min(index, lists.length)), 0, list);
  return {
    selectedId: selectedId === list.id ? list.id : state.selectedId,
    lists,
  };
}

export function clearArchivedInItems(items) {
  return items.filter((entry) => !entry.archived);
}

export function nextThemeMode(current) {
  if (current === "system") return "dark";
  if (current === "dark") return "light";
  return "system";
}
