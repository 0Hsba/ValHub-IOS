// Small per-phone settings kept in localStorage (never sent anywhere).
const get = (k, d) => { try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage unavailable */ } };

export const THEMES = { red: "#ff4655", mint: "#4ee0b5", blue: "#4aa8ff", violet: "#a97bff", orange: "#ff9a3c" };
export const getTheme = () => (THEMES[get("theme", "red")] ? get("theme", "red") : "red");
export function setTheme(name) { if (THEMES[name]) { set("theme", name); applyTheme(); } }
export const isLight = () => get("light", false) === true;
export function setLight(on) { set("light", !!on); applyTheme(); }
export function applyTheme() {
  document.documentElement.style.setProperty("--red", THEMES[getTheme()]);
  document.documentElement.classList.toggle("light", isLight());
}

const today = () => new Date().toDateString();
// Session goal: wins wanted today. The target survives, the day resets the count automatically.
export const getGoal = () => get("goal", 0);
export const setGoal = (n) => set("goal", Math.max(0, Math.min(20, n)));
export function winsToday(matches, now = Date.now()) {
  const d = new Date(now).toDateString();
  return matches.filter((m) => m.won === true && new Date(m.startedAt).toDateString() === d).length;
}
export function gamesToday(matches, now = Date.now()) {
  const d = new Date(now).toDateString();
  return matches.filter((m) => new Date(m.startedAt).toDateString() === d).length;
}
export const _today = today;

// Streamer mode: hides player names in scoreboards and shared images.
export const isStreamer = () => get("streamer", false) === true;
export const setStreamer = (on) => set("streamer", !!on);
export const shownName = (name) => (isStreamer() ? "Hidden (streamer mode)" : name);

// Favorite weapons (uuids), match notes (by match id), target rank (tier number, 0 = none).
export const getFavWeapons = () => { const v = get("favWeapons", []); return Array.isArray(v) ? v : []; };
export function toggleFavWeapon(id) {
  const l = getFavWeapons(), i = l.indexOf(id);
  if (i >= 0) l.splice(i, 1); else l.push(id);
  set("favWeapons", l); return i < 0;
}
export const getNote = (matchId) => { const n = get("notes", {}); return (n && n[matchId]) || ""; };
export function setNote(matchId, text) {
  const n = get("notes", {}) || {};
  if (text.trim()) n[matchId] = text.slice(0, 500); else delete n[matchId];
  set("notes", n);
}
export const getTargetTier = () => get("targetTier", 0);
export const setTargetTier = (t) => set("targetTier", Number(t) || 0);

// Home cards the user hid (keys: week, goal, best, rankgoal, wish, alerts).
export const getHidden = () => { const v = get("hiddenCards", []); return Array.isArray(v) ? v : []; };
export function toggleHidden(key) { const l = getHidden(), i = l.indexOf(key); if (i >= 0) l.splice(i, 1); else l.push(key); set("hiddenCards", l); return i < 0; }

// Backup of everything kept on the phone.
const BACKUP_KEYS = ["wishlist", "theme", "goal", "streamer", "favWeapons", "notes", "targetTier", "hiddenCards", "presets", "light", "purchases"];
export function exportSettings() {
  const out = {};
  for (const k of BACKUP_KEYS) { try { const v = localStorage.getItem(k); if (v !== null) out[k] = JSON.parse(v); } catch { /* skip unreadable value */ } }
  return JSON.stringify({ app: "valhub", version: 1, data: out }, null, 2);
}
const isArr = (v) => Array.isArray(v) && v.length <= 500;
const isBool = (v) => typeof v === "boolean";
const VALID = {
  wishlist: (v) => isArr(v) && v.every((x) => x && typeof x.id === "string" && typeof x.name === "string" && (x.icon === undefined || (typeof x.icon === "string" && (x.icon === "" || x.icon.startsWith("https://"))))),
  theme: (v) => typeof v === "string" && !!THEMES[v],
  goal: (v) => Number.isInteger(v) && v >= 0 && v <= 20,
  streamer: isBool, light: isBool,
  favWeapons: (v) => isArr(v) && v.every((x) => typeof x === "string"),
  notes: (v) => !!v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string" && x.length <= 500),
  targetTier: (v) => Number.isInteger(v) && v >= 0 && v <= 30,
  hiddenCards: (v) => isArr(v) && v.every((x) => typeof x === "string"),
  presets: (v) => isArr(v) && v.every((p) => p && typeof p.name === "string" && Array.isArray(p.guns) && p.guns.length <= 30 && p.guns.every((g) => g && typeof g.ID === "string" && typeof g.SkinID === "string")),
  purchases: (v) => isArr(v) && v.every((p) => p && Number.isFinite(p.vp) && p.vp > 0 && typeof p.day === "string" && typeof (p.label ?? "") === "string"),
};
// Returns how many settings were restored (0 for a file that is not a ValHub backup).
export function importSettings(text) {
  let j; try { j = JSON.parse(text); } catch { return 0; }
  if (j?.app !== "valhub" || typeof j.data !== "object" || !j.data) return 0;
  let n = 0;
  for (const k of BACKUP_KEYS) if (k in j.data && VALID[k](j.data[k])) { set(k, j.data[k]); n++; }
  return n;
}

// Loadout presets: [{ name, guns: [{ID, SkinID, SkinLevelID, ChromaID, CharmInstanceID?, CharmID?, CharmLevelID?}] }]
export const getPresets = () => { const v = get("presets", []); return Array.isArray(v) ? v : []; };
export function savePreset(name, guns) {
  const clean = (guns ?? []).filter((g) => g?.ID && g.SkinID).map((g) => ({ ID: g.ID, SkinID: g.SkinID, SkinLevelID: g.SkinLevelID, ChromaID: g.ChromaID,
    ...(g.CharmInstanceID ? { CharmInstanceID: g.CharmInstanceID, CharmID: g.CharmID, CharmLevelID: g.CharmLevelID } : {}) }));
  const list = getPresets().filter((p) => p.name !== name);
  list.push({ name: String(name).slice(0, 40), guns: clean });
  set("presets", list.slice(-10));
}
export function deletePreset(name) { set("presets", getPresets().filter((p) => p.name !== name)); }

// Spending log (VP you noted yourself): [{ day, vp, label }]
export const getPurchases = () => { const v = get("purchases", []); return Array.isArray(v) ? v : []; };
export function addPurchase(vp, label, day = new Date().toISOString().slice(0, 10)) {
  const n = Math.round(Number(vp));
  if (!(n > 0)) return false;
  set("purchases", [...getPurchases(), { day, vp: n, label: String(label ?? "").slice(0, 60) }].slice(-200));
  return true;
}
export function removePurchase(index) { const l = getPurchases(); l.splice(index, 1); set("purchases", l); }
export const totalSpent = (list = getPurchases()) => list.reduce((a, p) => a + p.vp, 0);
