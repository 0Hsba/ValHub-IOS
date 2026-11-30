import { pd } from "./riot.js";

export function normalizeContracts(raw) {
  return {
    contracts: (raw.Contracts ?? []).map((c) => ({
      id: c.ContractDefinitionID,
      levelReached: c.ProgressionLevelReached ?? 0,
      progressToNext: c.ProgressionTowardsNextLevel ?? 0,
      totalXp: c.ContractProgression?.TotalProgressionEarned ?? 0,
    })),
    missions: (raw.Missions ?? []).map((m) => ({
      id: m.ID,
      complete: !!m.Complete,
      expiresAt: m.ExpirationTime ?? null,
      objectives: Object.entries(m.Objectives ?? {}).map(([id, progress]) => ({ id, progress })),
    })),
    weeklyRefillTime: raw.MissionMetadata?.WeeklyRefillTime ?? null,
  };
}

export async function getContracts(env, accountId) {
  return normalizeContracts(await pd(env, accountId, "/contracts/v1/contracts/{puuid}"));
}
