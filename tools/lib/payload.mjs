export function buildPayload(settings, region, shard, label) {
  return { cookies: settings.cookies, region, shard, ...(label ? { label } : {}) };
}
