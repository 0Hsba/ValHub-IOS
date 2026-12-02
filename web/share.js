import { resolveMap, resolveAgent } from "./assets.js";
import { shownName } from "./prefs.js";

// Draws the scoreboard on a canvas and hands it to the share sheet (or downloads it).
export async function shareScoreboard(d) {
  const map = (await resolveMap(d.mapId)).name;
  const mine = d.teams.find((t) => t.teamId === d.myTeamId), other = d.teams.find((t) => t.teamId !== d.myTeamId);
  const players = [...d.players];
  const rows = players.length;
  const W = 900, rowH = 54, H = 150 + rows * rowH + 40;
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = c.getContext("2d");
  g.fillStyle = "#0f1923"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#ece8e1"; g.font = "bold 44px sans-serif"; g.fillText(map, 30, 62);
  g.textAlign = "right"; g.fillText(`${mine?.roundsWon ?? 0} – ${other?.roundsWon ?? 0}`, W - 30, 62);
  g.textAlign = "left"; g.fillStyle = "#93a1ae"; g.font = "24px sans-serif";
  g.fillText(mine ? (mine.won ? "Victory" : "Defeat") : "", 30, 100);
  const agents = await Promise.all(players.map((p) => resolveAgent(p.agentId)));
  let y = 130;
  players.forEach((p, i) => {
    g.fillStyle = p.teamId === d.myTeamId ? "#1c2733" : "#2a1d26"; g.fillRect(20, y, W - 40, rowH - 6);
    g.fillStyle = p.isMe ? "#ff4655" : "#ece8e1"; g.font = "bold 24px sans-serif"; g.textAlign = "left";
    g.fillText(`${p.name ? shownName(p.name + "#" + (p.tag ?? "")) : "Player"} · ${agents[i].name}`, 34, y + 34);
    g.textAlign = "right"; g.fillStyle = "#ece8e1";
    g.fillText(`${p.kills}/${p.deaths}/${p.assists}   ACS ${p.acs}   HS ${p.hs}%`, W - 34, y + 34);
    y += rowH;
  });
  g.textAlign = "left"; g.fillStyle = "#5d6b78"; g.font = "18px sans-serif"; g.fillText("ValHub", 30, H - 16);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  const file = new File([blob], "valhub-match.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return "shared"; }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "valhub-match.png" });
  a.click(); return "downloaded";
}

// Wishlist as a plain text image (picture URLs are not drawn: they may block canvas export).
export async function shareWishlist(items) {
  const W = 900, H = 130 + items.length * 52 + 40;
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const g = c.getContext("2d");
  g.fillStyle = "#0f1923"; g.fillRect(0, 0, W, H);
  g.fillStyle = "#ece8e1"; g.font = "bold 44px sans-serif"; g.fillText("My Valorant wishlist", 30, 70);
  g.font = "28px sans-serif";
  items.forEach((it, i) => { g.fillStyle = i % 2 ? "#1c2733" : "#16212b"; g.fillRect(20, 100 + i * 52, W - 40, 46); g.fillStyle = "#ece8e1"; g.fillText(`★ ${it.name}`, 36, 134 + i * 52); });
  g.fillStyle = "#5d6b78"; g.font = "18px sans-serif"; g.fillText("ValHub", 30, H - 14);
  const blob = await new Promise((r) => c.toBlob(r, "image/png"));
  const file = new File([blob], "valhub-wishlist.png", { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return "shared"; }
  Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "valhub-wishlist.png" }).click();
  return "downloaded";
}
