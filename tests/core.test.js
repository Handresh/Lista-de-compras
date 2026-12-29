import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clearArchivedInItems,
  createId,
  createItem,
  createList,
  editItemInItems,
  groupHistory,
  initialState,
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
  toggleItemInItems,
  validateState,
} from "../core.js";

test("createId works with randomUUID, getRandomValues, and fallback", () => {
  const fixed = "11111111-1111-4111-8111-111111111111";
  assert.equal(createId({ randomUUID: () => fixed }), fixed);

  const uuidV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
  const fromBytes = createId({
    getRandomValues: (arr) => {
      for (let i = 0; i < arr.length; i += 1) arr[i] = (i * 17 + 3) & 0xff;
      return arr;
    },
  });
  assert.match(fromBytes, uuidV4);
  assert.ok(createId(undefined).length > 5);
});

test("parseStoredState migrates v1 items and fills default optional fields", () => {
  const v1 = JSON.stringify([
    { id: "a", name: "Leche", createdAt: 100, boughtAt: null, archived: false },
  ]);
  const state = parseStoredState(null, v1);
  assert.equal(state.selectedId, "default");
  assert.equal(state.lists.length, 1);
  assert.deepEqual(state.lists[0].items[0], {
    id: "a",
    name: "Leche",
    quantity: "",
    category: "",
    createdAt: 100,
    boughtAt: null,
    archived: false,
  });
});

test("parseStoredState and validateState reject corrupt data", () => {
  assert.throws(() => parseStoredState("{bad json", null), SyntaxError);
  assert.throws(() => validateState({ selectedId: "x", lists: [] }));
  assert.throws(() => validateState({
    selectedId: "a",
    lists: [
      { id: "a", name: "Uno", items: [] },
      { id: "a", name: "Dos", items: [] },
    ],
  }));
  assert.throws(() => validateState({
    selectedId: "missing",
    lists: [{ id: "a", name: "Uno", items: [] }],
  }));
  assert.throws(() => validateState({
    selectedId: "a",
    lists: [{
      id: "a",
      name: "Uno",
      items: [
        { id: "1", name: "Pan", createdAt: 1, boughtAt: null, archived: false },
        { id: "1", name: "Sal", createdAt: 2, boughtAt: null, archived: false },
      ],
    }],
  }));
});

test("parseImportPayload accepts v2 backups and v1 arrays and rejects invalid payloads", () => {
  const item = createItem("Tomate", { quantity: "1 kg", category: "Frutas y verduras", now: 10, id: "t1" });
  const backup = JSON.stringify({
    version: 2,
    exportedAt: "2026-12-29T00:00:00.000Z",
    selectedId: "l1",
    lists: [{ id: "l1", name: "Feria", items: [item] }],
  });
  const imported = parseImportPayload(backup);
  assert.equal(imported.lists[0].name, "Feria");
  assert.equal(imported.lists[0].items[0].quantity, "1 kg");

  const importedV1 = parseImportPayload(JSON.stringify([item]));
  assert.equal(importedV1.lists[0].id, "default");
  assert.equal(importedV1.lists[0].items.length, 1);

  assert.throws(() => parseImportPayload(JSON.stringify({ hello: "world" })));
});

test("item lifecycle: create, edit, toggle, undo, remove, restore, split, groupHistory, clearArchived", () => {
  const a = createItem("  Pan  ", { quantity: " 2 u ", category: "Panadería", now: 1, id: "1" });
  const b = createItem("Leche", { now: 2, id: "2" });
  assert.equal(a.name, "Pan");
  assert.equal(a.quantity, "2 u");

  let items = [a, b];
  items = editItemInItems(items, "1", { name: "Pan integral", quantity: "1", category: "Panadería" });
  assert.equal(items[0].name, "Pan integral");
  assert.equal(items[0].quantity, "1");

  items = toggleItemInItems(items, "1", null, 500);
  assert.equal(items[0].boughtAt, 500);
  // Ignores stale toggle attempt.
  assert.equal(toggleItemInItems(items, "1", null, 600)[0].boughtAt, 500);
  // Undo toggle.
  items = toggleItemInItems(items, "1", 500, null);
  assert.equal(items[0].boughtAt, null);

  const split = splitListItems([items[0], { ...items[1], boughtAt: 1000 }]);
  assert.equal(split.pending.length, 1);
  assert.equal(split.bought.length, 1);
  assert.equal(split.percent, 50);

  const archived = { ...items[1], boughtAt: 1000, archived: true };
  const afterClear = clearArchivedInItems([items[0], archived]);
  assert.equal(afterClear.length, 1);
  const restoredAll = restoreItemsInItems(afterClear, [archived]);
  assert.equal(restoredAll.length, 2);

  const removed = removeItemInItems(restoredAll, "1");
  assert.equal(removed.length, 1);
  assert.equal(restoreItemInItems(removed, items[0]).length, 2);

  const fmt = new Intl.DateTimeFormat("es", { dateStyle: "long", timeZone: "UTC" });
  const groups = groupHistory([archived, { ...items[0], boughtAt: 2000 }], fmt);
  assert.equal(groups.length, 1);
  assert.equal(groups[0][1][0].id, "1");
});

test("list lifecycle: rename, remove (not last), restore, and theme cycle", () => {
  const base = initialState([]);
  assert.equal(removeListFromState(base, "default").lists.length, 1);

  const second = createList("Farmacia", "f1");
  let state = { selectedId: "f1", lists: [...base.lists, second] };
  state = renameListInState(state, "f1", "  Botica  ");
  assert.equal(state.lists[1].name, "Botica");

  const deleted = state.lists[1];
  state = removeListFromState(state, "f1");
  assert.equal(state.lists.length, 1);
  assert.equal(state.selectedId, "default");

  state = restoreListInState(state, deleted, 1, "f1");
  assert.equal(state.lists.length, 2);
  assert.equal(state.selectedId, "f1");

  assert.equal(nextThemeMode("system"), "dark");
  assert.equal(nextThemeMode("dark"), "light");
  assert.equal(nextThemeMode("light"), "system");
});
