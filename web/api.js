import { WORKER_URL } from "./config.js";

export class ApiError extends Error {
  constructor(status, code, info = {}) { super(code); this.status = status; this.code = code; this.info = info; }
}

export function getAccessCode() {
  try { return localStorage.getItem("access-code"); } catch { return null; }
}
export function getAccountId() {
  try { return localStorage.getItem("account-id") || "main"; } catch { return "main"; }
}
export function setAccountId(id) {
  try { localStorage.setItem("account-id", id); } catch { /* storage unavailable */ }
}
export function setAccessCode(code) {
  try { localStorage.setItem("access-code", code); } catch { /* storage unavailable */ }
}

async function request(path, accountId, init = {}) {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${WORKER_URL}${path}${sep}account=${encodeURIComponent(accountId)}`, {
    ...init,
    headers: { "X-Access-Code": getAccessCode() ?? "", ...(init.headers ?? {}) },
  });
  if (!res.ok) {
    let code = "unknown", info = {};
    try { info = await res.json(); code = info.error ?? code; } catch { /* body is not JSON */ }
    throw new ApiError(res.status, code, info);
  }
  return res.json();
}

export const getShop = (accountId = getAccountId()) => request("/shop", accountId);
export const getRank = (accountId = getAccountId()) => request("/rank", accountId);
export const getMatches = (accountId = getAccountId(), n = 10, queue = "competitive") => request(`/matches?n=${n}&queue=${encodeURIComponent(queue)}`, accountId);
export const getPrices = (accountId = getAccountId()) => request("/prices", accountId);
export const getMatchDetail = (matchId, accountId = getAccountId()) => request(`/matches/${encodeURIComponent(matchId)}`, accountId);
export const getContracts = (accountId = getAccountId()) => request("/contracts", accountId);
export const getCollection = (accountId = getAccountId()) => request("/collection", accountId);
export const equip = async (edit, accountId = getAccountId()) =>
  (await request("/loadout/equip", accountId, { method: "POST", body: JSON.stringify(edit), headers: { "Content-Type": "application/json" } })).loadout;
export const getPlayerStats = (puuid, accountId = getAccountId()) => request(`/player-stats/${encodeURIComponent(puuid)}`, accountId);
export const getShopHistory = (accountId = getAccountId()) => request("/shop-history", accountId);
export const getHistory = (accountId = getAccountId()) => request("/history", accountId);
export const getPregame = (accountId = getAccountId()) => request("/pregame", accountId);
export const pickAgent = (action, matchId, agentId, accountId = getAccountId()) =>
  request(`/pregame/${action}`, accountId, { method: "POST", body: JSON.stringify({ matchId, agentId }), headers: { "Content-Type": "application/json" } });
export async function getAccounts() {
  const res = await fetch(`${WORKER_URL}/accounts`, { headers: { "X-Access-Code": getAccessCode() ?? "" } });
  if (!res.ok) throw new ApiError(res.status, "accounts");
  return (await res.json()).accounts;
}
