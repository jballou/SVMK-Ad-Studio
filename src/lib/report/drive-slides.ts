import "server-only";
import { client } from "@/lib/import/drive";

const FILES = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const FOLDER = "Ad Studio reports";
const SLIDES = "application/vnd.google-apps.presentation";
const PPTX = "application/vnd.openxmlformats-officedocument.presentationml.presentation";

/** The folder reports go in: REPORTS_FOLDER_ID when set (it can be in a shared drive), else a folder named "Ad Studio reports" in the connected account's My Drive, made on first use. */
async function reportsFolder(): Promise<string> {
  const fixed = process.env.REPORTS_FOLDER_ID?.trim();
  if (fixed) return fixed;
  const c = await client();
  const q = `name='${FOLDER}' and mimeType='application/vnd.google-apps.folder' and 'root' in parents and trashed=false`;
  const found = await c.request<{ files?: { id: string }[] }>({ url: `${FILES}?q=${encodeURIComponent(q)}&fields=files(id)&supportsAllDrives=true&includeItemsFromAllDrives=true` });
  if (found.data.files?.[0]) return found.data.files[0].id;
  const made = await c.request<{ id: string }>({ url: `${FILES}?fields=id&supportsAllDrives=true`, method: "POST", data: { name: FOLDER, mimeType: "application/vnd.google-apps.folder" } });
  return made.data.id;
}

/**
 * Uploads a .pptx to Drive and has Drive convert it to a Google Slides presentation, then lets the person who asked for it edit it
 * (no email is sent). Returns the link to open it.
 */
export async function createSlidesFromPptx(pptx: Buffer, name: string, shareWith: string): Promise<{ id: string; url: string }> {
  const c = await client();
  const parent = await reportsFolder();
  const boundary = `adstudio${Date.now().toString(36)}`;
  const meta = JSON.stringify({ name, mimeType: SLIDES, parents: [parent] });
  const body = Buffer.concat([
    Buffer.from(`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n--${boundary}\r\nContent-Type: ${PPTX}\r\n\r\n`),
    pptx,
    Buffer.from(`\r\n--${boundary}--`),
  ]);
  const made = await c.request<{ id: string; webViewLink?: string }>({
    url: `${UPLOAD}?uploadType=multipart&supportsAllDrives=true&fields=id,webViewLink`,
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    data: body,
  });
  const id = made.data.id;
  await c.request({ url: `${FILES}/${id}/permissions?sendNotificationEmail=false&supportsAllDrives=true`, method: "POST", data: { type: "user", role: "writer", emailAddress: shareWith } });
  return { id, url: made.data.webViewLink ?? `https://docs.google.com/presentation/d/${id}/edit` };
}
