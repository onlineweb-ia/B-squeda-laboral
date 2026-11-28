export interface D1Statement {
  first<T = unknown>(): Promise<T | null>;
}

export interface D1Database {
  prepare(query: string): D1Statement;
}

export interface WorkerEnv {
  DB?: D1Database;
}

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff"
    }
  });
}

export async function handleRequest(request: Request, env: WorkerEnv): Promise<Response> {
  const url = new URL(request.url);

  if (url.pathname === "/health") {
    if (request.method !== "GET") {
      return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    }
    return json({ status: "ok" });
  }

  if (url.pathname === "/ready") {
    if (request.method !== "GET") {
      return json({ error: "METHOD_NOT_ALLOWED" }, 405);
    }
    if (!env.DB) return json({ status: "not_ready" }, 503);

    try {
      await env.DB.prepare("SELECT 1 AS ready").first();
      return json({ status: "ready" });
    } catch {
      return json({ status: "not_ready" }, 503);
    }
  }

  return json({ error: "NOT_FOUND" }, 404);
}

export default {
  fetch(request: Request, env: WorkerEnv): Promise<Response> {
    return handleRequest(request, env);
  }
};
