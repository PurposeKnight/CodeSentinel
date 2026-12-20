import { API_URL } from "@/lib/server-api";
import { mode } from "@/lib/native/config";
import { handleNativeApi } from "@/lib/native/api";
export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
async function proxy(
  request: Request,
  context: { params: Promise<{ path: string[] }> },
) {
  const { path } = await context.params;
  if (path[0] !== "v1" || path.some((part) => part === ".."))
    return Response.json({ detail: "Unknown API route." }, { status: 404 });
  if (mode() !== "external") return handleNativeApi(request, path.slice(1));
  const url = new URL(request.url);
  const headers = new Headers();
  for (const name of ["cookie", "content-type", "accept"]) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  try {
    const response = await fetch(
      `${API_URL}/api/${path.map(encodeURIComponent).join("/")}${url.search}`,
      {
        method: request.method,
        headers,
        redirect: "manual",
        cache: "no-store",
        body: ["GET", "HEAD"].includes(request.method)
          ? undefined
          : await request.arrayBuffer(),
        signal: AbortSignal.timeout(30000),
      },
    );
    const outgoing = new Headers();
    for (const name of ["content-type", "location"]) {
      const value = response.headers.get(name);
      if (value) outgoing.set(name, value);
    }
    for (const value of response.headers.getSetCookie())
      outgoing.append("set-cookie", value);
    outgoing.set("cache-control", "no-store");
    return new Response(response.body, {
      status: response.status,
      headers: outgoing,
    });
  } catch {
    return Response.json(
      { detail: "The API is unavailable. Check that the backend is running." },
      { status: 502 },
    );
  }
}
export const GET = proxy;
export const POST = proxy;
