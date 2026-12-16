import type { APIRoute } from "astro";
import { getStorage } from "../../lib/server/context";
import { serveMedia } from "../../lib/server/media";

export const GET: APIRoute = ({ params }) => serveMedia(getStorage(), params.key ?? "");
