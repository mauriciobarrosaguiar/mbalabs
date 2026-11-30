import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const ownerKey = "dronegestor:deviceOwner:v1";
const missionKey = "dronegestor:mission:v2";
const source = readFileSync(new URL("../src/app/apps/dronegestor/DroneActiveOperationBridge.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

function mount(memory, authUserId, deviceOwner, online = true) {
  const listeners = new Map();
  const localStorage = {
    get length() { return memory.size; },
    key(index) { return Array.from(memory.keys())[index] ?? null; },
    getItem(key) { return memory.get(key) ?? null; },
    setItem(key, value) { memory.set(key, value); },
    removeItem(key) { memory.delete(key); },
  };
  let effect;
  let authEvent;
  let tick;
  let status = "checking";
  const jsx = (type, props) => ({ type, props });
  const imports = {
    "react/jsx-runtime": { jsx, jsxs: jsx },
    react: {
      useLayoutEffect(callback) { effect = callback; },
      useState() { return [status, (next) => { status = next; }]; },
    },
    "@mba-labs/shared/supabase/client": {
      createSupabaseClient: () => ({
        auth: {
          onAuthStateChange(callback) {
            authEvent = callback;
            return { data: { subscription: { unsubscribe() {} } } };
          },
        },
      }),
    },
  };
  const environment = {
    exports: {},
    require: (path) => imports[path],
    navigator: { onLine: online },
    localStorage,
    window: {
      setInterval(callback) { tick = callback; },
      addEventListener(name, listener) { listeners.set(name, listener); },
    },
  };
  runInNewContext(outputText, environment);
  const render = () => environment.exports.DroneActiveOperationBridge({ authUserId, deviceOwner, children: "conteúdo privado" });
  const initial = render();
  effect();
  return {
    initial,
    render,
    tick: () => tick(),
    auth(event, userId) { authEvent(event, userId ? { user: { id: userId } } : null); },
    ownerChanged() { listeners.get("storage")({ storageArea: localStorage, key: ownerKey }); },
    logout() { listeners.get("submit")({ target: { getAttribute: () => "/sair" } }); },
    logoutChanged() { listeners.get("storage")({ storageArea: localStorage, key: "dronegestor:sessionInvalidation:v1" }); },
  };
}

test("superseded AgroVoo tab hides its content and leaves the current owner's mission intact", () => {
  const memory = new Map();
  const oldTab = mount(memory, "auth-a", "empresa-a:usuario-a");
  assert.equal(oldTab.initial.props.role, "status");
  oldTab.auth("INITIAL_SESSION", "auth-a");
  assert.equal(oldTab.render(), "conteúdo privado");
  memory.set(missionKey, JSON.stringify({ ordemServicoId: "os-a" }));

  const newTab = mount(memory, "auth-b", "empresa-b:usuario-b");
  newTab.auth("INITIAL_SESSION", "auth-b");
  memory.set(missionKey, JSON.stringify({ ordemServicoId: "os-b" }));
  oldTab.ownerChanged();
  oldTab.tick();
  oldTab.auth("SIGNED_IN", "auth-a");

  assert.equal(oldTab.render().props.role, "alertdialog");
  assert.equal(newTab.render(), "conteúdo privado");
  assert.equal(memory.get(ownerKey), "empresa-b:usuario-b");
  assert.equal(JSON.parse(memory.get(missionKey)).ordemServicoId, "os-b");
  assert.equal(JSON.parse(JSON.parse(memory.get("dronegestor:userBackup:v1:empresa-a%3Ausuario-a"))[missionKey]).ordemServicoId, "os-a");
});

test("a restored tab cannot take ownership if the browser already has a different login", () => {
  const memory = new Map([[ownerKey, "empresa-b:usuario-b"]]);
  const restored = mount(memory, "auth-a", "empresa-a:usuario-a");
  restored.auth("INITIAL_SESSION", "auth-b");
  assert.equal(restored.render().props.role, "alertdialog");
  assert.equal(memory.get(ownerKey), "empresa-b:usuario-b");
});

test("offline access can resume for the same local owner", () => {
  const memory = new Map([[ownerKey, "empresa-a:usuario-a"]]);
  const offlineTab = mount(memory, "auth-a", "empresa-a:usuario-a", false);
  offlineTab.auth("INITIAL_SESSION");
  assert.equal(offlineTab.render(), "conteúdo privado");
  offlineTab.auth("SIGNED_OUT");
  assert.equal(offlineTab.render().props.role, "alertdialog");
});

test("server logout invalidates another tab without an auth event or owner change", () => {
  const memory = new Map();
  const oldTab = mount(memory, "auth-a", "empresa-a:usuario-a");
  oldTab.auth("INITIAL_SESSION", "auth-a");
  const logoutTab = mount(memory, "auth-a", "empresa-a:usuario-a");
  logoutTab.auth("INITIAL_SESSION", "auth-a");
  memory.set(missionKey, JSON.stringify({ ordemServicoId: "os-a", hectares: 2 }));
  logoutTab.logout();
  oldTab.logoutChanged();
  assert.equal(oldTab.render().props.role, "alertdialog");
  assert.equal(memory.get(ownerKey), "empresa-a:usuario-a");
  assert.equal(JSON.parse(memory.get(missionKey)).hectares, 2);
});

test("timer catches logout even when the storage event was missed", () => {
  const memory = new Map();
  const oldTab = mount(memory, "auth-a", "empresa-a:usuario-a");
  oldTab.auth("INITIAL_SESSION", "auth-a");
  oldTab.logout();
  oldTab.tick();
  assert.equal(oldTab.render().props.role, "alertdialog");
});
