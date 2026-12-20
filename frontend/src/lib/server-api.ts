import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
export const API_URL = (process.env.API_URL || "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);
export async function serverApi<T>(
  path: string,
  authenticated = true,
): Promise<T> {
  const token = (await cookies()).get("session_token")?.value;
  if (authenticated && !token) redirect("/login");
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/v1${path}`, {
      headers: token ? { Cookie: `session_token=${token}` } : {},
      cache: "no-store",
      signal: AbortSignal.timeout(12000),
    });
  } catch {
    throw new Error(
      "The CodeSentinel API is unavailable. Start the backend and try again.",
    );
  }
  if (authenticated && response.status === 401) redirect("/login?expired=1");
  if (!response.ok)
    throw new Error(
      `Could not load this page (${response.status}). Please try again.`,
    );
  return response.json();
}
