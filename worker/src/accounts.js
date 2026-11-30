const key = (id) => `acc:${id}`;

export async function saveAccount(env, id, data) {
  await env.ACCOUNTS.put(key(id), JSON.stringify(data));
}

export async function getAccount(env, id) {
  const raw = await env.ACCOUNTS.get(key(id));
  return raw ? JSON.parse(raw) : null;
}

export async function listAccounts(env) {
  const { keys } = await env.ACCOUNTS.list({ prefix: "acc:" });
  return keys.map((k) => k.name.slice(4));
}

export async function deleteAccount(env, id) {
  await env.ACCOUNTS.delete(key(id));
}

export async function listAccountSummaries(env) {
  const ids = await listAccounts(env);
  return Promise.all(ids.map(async (id) => ({ id, label: (await getAccount(env, id))?.label ?? id })));
}
