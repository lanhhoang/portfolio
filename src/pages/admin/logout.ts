import type { APIRoute } from "astro";
import { deleteSession, SESSION_COOKIE } from "../../lib/server/auth/session";
import { getDb } from "../../lib/server/context";

export const POST: APIRoute = async ({ cookies, redirect }) => {
  const token = cookies.get(SESSION_COOKIE)?.value;
  if (token) await deleteSession(getDb(), token);
  cookies.delete(SESSION_COOKIE, { path: "/" });
  return redirect("/admin/login", 303);
};

export const GET: APIRoute = () =>
  new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } });
