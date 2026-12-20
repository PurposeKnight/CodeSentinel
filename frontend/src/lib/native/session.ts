import { createHash } from "node:crypto";
import { EncryptJWT, jwtDecrypt } from "jose";
import type { User } from "../types";
import { ApiError } from "./config";

export interface Session {
  user: User;
  token: string;
}
function key() {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 32)
    throw new ApiError(
      503,
      "Configure SESSION_SECRET with at least 32 random characters.",
    );
  return new Uint8Array(createHash("sha256").update(secret).digest());
}
export function cookie(request: Request, name: string): string {
  const part = request.headers
    .get("cookie")
    ?.split(";")
    .map((value) => value.trim())
    .find((value) => value.startsWith(`${name}=`));
  return part ? part.slice(name.length + 1) : "";
}
export function setCookie(
  response: Response,
  request: Request,
  name: string,
  value: string,
  maxAge = 28_800,
) {
  const secure =
    new URL(request.url).protocol === "https:" || Boolean(process.env.VERCEL);
  response.headers.append(
    "set-cookie",
    `${name}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure ? "; Secure" : ""}`,
  );
}
export async function sealSession(session: Session, lifetime = 28_800) {
  return new EncryptJWT({ user: session.user, token: session.token })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setIssuedAt()
    .setExpirationTime(`${Math.min(lifetime, 28_800)}s`)
    .setIssuer("codesentinel")
    .setAudience("codesentinel-dashboard")
    .encrypt(key());
}
export async function readSession(request: Request): Promise<Session> {
  try {
    const { payload } = await jwtDecrypt(
      cookie(request, "session_token"),
      key(),
      { issuer: "codesentinel", audience: "codesentinel-dashboard" },
    );
    const user = payload.user as User;
    if (!user?.id || !user.username || typeof payload.token !== "string")
      throw new Error("Invalid session");
    return { user, token: payload.token };
  } catch {
    throw new ApiError(401, "Your session expired. Sign in again.");
  }
}
