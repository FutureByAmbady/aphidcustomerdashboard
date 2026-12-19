const headers = {
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers });

async function database(env, path, options = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_ANON_KEY || env.SUPABASE_KEY;
  if (!key || !env.SUPABASE_URL) throw new Error('Unconfigured');
  const res = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
      ...(options.headers || {}),
    },
  });
  if (!res.ok) throw new Error(`DB ${res.status}`);
  return res.json();
}

export const onRequestOptions = () => new Response(null, { status: 204, headers });

export async function onRequestGet({ env }) {
  const deviceId = env.DASHBOARD_DEVICE_ID || 'PI5-001';
  try {
    const rows = await database(
      env,
      `spray_logs?select=id,device_id,sprayed_date,created_at&device_id=eq.${encodeURIComponent(deviceId)}&order=sprayed_date.desc,id.desc&limit=50`
    );
    return json({ logs: Array.isArray(rows) ? rows : [] });
  } catch (err) {
    return json({ detail: err.message }, 503);
  }
}

export async function onRequestPost({ request, env }) {
  const deviceId = env.DASHBOARD_DEVICE_ID || 'PI5-001';
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ detail: 'Invalid JSON' }, 400);
  }
  const date = typeof body?.sprayed_date === 'string' ? body.sprayed_date.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return json({ detail: 'Invalid date' }, 400);
  try {
    const rows = await database(env, 'spray_logs', {
      method: 'POST',
      body: JSON.stringify({ device_id: deviceId, sprayed_date: date }),
    });
    return json({ log: Array.isArray(rows) ? rows[0] : rows }, 201);
  } catch (err) {
    return json({ detail: err.message }, 503);
  }
}

export async function onRequestDelete({ request, env }) {
  const id = new URL(request.url).searchParams.get('id');
  if (!id || !/^\d+$/.test(id)) return json({ detail: 'Invalid id' }, 400);
  try {
    await database(env, `spray_logs?id=eq.${id}`, { method: 'DELETE' });
    return json({ deleted: Number(id) });
  } catch (err) {
    return json({ detail: err.message }, 503);
  }
}
