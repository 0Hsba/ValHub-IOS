const COLS = ["id", "at", "map", "agent", "won", "k", "d", "a", "pts", "r", "dmg", "hd", "bd", "lg", "fk"];

// Stored match history -> CSV text (one row per match, newest first).
export function historyToCsv(history) {
  const esc = (v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const rows = history.map((m) => COLS.map((c) => esc(c === "at" && m.at != null ? new Date(m.at).toISOString() : m[c])).join(","));
  return [COLS.join(","), ...rows].join("\n");
}

export async function downloadCsv(history) {
  const blob = new Blob([historyToCsv(history)], { type: "text/csv" });
  const file = new File([blob], "valhub-history.csv", { type: "text/csv" });
  if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; }
  Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: "valhub-history.csv" }).click();
}
