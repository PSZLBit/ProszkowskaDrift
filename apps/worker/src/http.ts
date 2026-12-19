/** JSON responses for the Worker API. Errors use protocol v2 error codes where one fits. */
export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

/**
 * CSRF guard for cookie-authenticated requests (D-58): the browser's Origin
 * header must match this Worker's origin. SameSite=Lax cookies are the second
 * layer.
 */
export function isSameOrigin(request: Request): boolean {
  return request.headers.get('Origin') === new URL(request.url).origin;
}

export function error(code: string, status: number): Response {
  return json({ error: code }, status);
}
