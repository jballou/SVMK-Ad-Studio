import { streamDriveMedia } from "@/lib/import/drive-stream";

/** Streams an ad's audio file from Drive so viewers don't need Drive access. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return streamDriveMedia(req, ctx.params, "audio/");
}
