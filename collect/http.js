export async function getJson(url, { headers = {}, timeout = 30000, ...rest } = {}) {
  const res = await fetch(url, {
    ...rest,
    headers: { accept: 'application/json', 'user-agent': 'tankpriser/1.0', ...headers },
    signal: AbortSignal.timeout(timeout),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status} from ${new URL(url).host}`);
  return res.json();
}
