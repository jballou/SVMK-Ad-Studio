import "server-only";
import { GoogleAuth } from "google-auth-library";
import { oauthDriveClient } from "@/lib/google/oauth";
import { AssetError, MAX_BYTES } from "@/lib/assets/validate";

const FOLDER = "application/vnd.google-apps.folder";
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];

export interface DriveFile {
  id: string;
  name: string;
  mimeType: string;
  size?: number;
}

/** Pulls the file or folder id out of any common Drive link, or accepts a bare id. */
export function parseDriveId(input: string): string | null {
  const s = input.trim();
  const patterns = [/\/file\/d\/([\w-]{10,})/, /\/folders\/([\w-]{10,})/, /[?&]id=([\w-]{10,})/, /\/d\/([\w-]{10,})/];
  for (const p of patterns) {
    const m = p.exec(s);
    if (m) return m[1];
  }
  return /^[\w-]{20,}$/.test(s) ? s : null;
}

function credentials(): { client_email: string; private_key: string } | null {
  const raw = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export const driveConfigured = () => !!credentials();

/** True when Drive can be read: a service account, or a connected person's Google account. */
export async function driveAvailable(): Promise<boolean> {
  if (driveConfigured()) return true;
  try { await client(); return true; } catch { return false; }
}
export const driveServiceEmail = () => credentials()?.client_email;

export async function client() {
  const creds = credentials();
  // A service account is the real setup; until it exists, a connected person's Google account stands in.
  if (creds) return new GoogleAuth({ credentials: creds, scopes: ["https://www.googleapis.com/auth/drive", "https://www.googleapis.com/auth/spreadsheets"] }).getClient();
  const person = await oauthDriveClient();
  if (person) return person;
  throw new AssetError("Google Drive isn't connected yet. Connect it under Settings, or add GOOGLE_SERVICE_ACCOUNT_JSON.", 503);
}

const API = "https://www.googleapis.com/drive/v3/files";
const COMMON = "supportsAllDrives=true";

function friendly(e: unknown): never {
  const status = (e as { response?: { status?: number }; status?: number })?.response?.status ?? (e as { status?: number })?.status;
  if (status === 404 || status === 403) throw new AssetError(`Couldn't open that Drive item. Share it with ${driveServiceEmail() ?? "the service account"} (Viewer is enough) and try again.`, 404);
  if (e instanceof AssetError) throw e;
  throw new AssetError("Google Drive didn't respond. Try again in a moment.", 502);
}

const toFile = (f: { id: string; name: string; mimeType: string; size?: string }): DriveFile => ({ id: f.id, name: f.name, mimeType: f.mimeType, size: f.size ? Number(f.size) : undefined });

export async function resolveDrive(id: string): Promise<{ type: "file"; file: DriveFile } | { type: "folder"; name: string; files: DriveFile[] }> {
  const c = await client();
  try {
    const meta = await c.request<{ id: string; name: string; mimeType: string; size?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=id,name,mimeType,size&${COMMON}` });
    if (meta.data.mimeType !== FOLDER) return { type: "file", file: toFile(meta.data) };
    const q = encodeURIComponent(`'${id}' in parents and trashed = false and (${IMAGE_TYPES.map((t) => `mimeType = '${t}'`).join(" or ")})`);
    const list = await c.request<{ files: { id: string; name: string; mimeType: string; size?: string }[] }>({ url: `${API}?q=${q}&fields=files(id,name,mimeType,size)&pageSize=60&orderBy=name&includeItemsFromAllDrives=true&${COMMON}` });
    return { type: "folder", name: meta.data.name, files: list.data.files.map(toFile) };
  } catch (e) {
    friendly(e);
  }
}

export async function downloadDrive(id: string): Promise<{ bytes: Uint8Array; name: string }> {
  const c = await client();
  try {
    const meta = await c.request<{ name: string; mimeType: string; size?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=name,mimeType,size&${COMMON}` });
    if (!IMAGE_TYPES.includes(meta.data.mimeType)) throw new AssetError(`"${meta.data.name}" is a ${meta.data.mimeType.split("/").pop()} file. Only PNG, JPG and WebP images can be imported.`, 415);
    if (meta.data.size && Number(meta.data.size) > MAX_BYTES) throw new AssetError(`"${meta.data.name}" is ${(Number(meta.data.size) / 1e6).toFixed(1)} MB; the limit is ${MAX_BYTES / 1e6 | 0} MB.`, 413);
    const res = await c.request<ArrayBuffer>({ url: `${API}/${encodeURIComponent(id)}?alt=media&${COMMON}`, responseType: "arraybuffer" });
    return { bytes: new Uint8Array(res.data), name: meta.data.name };
  } catch (e) {
    friendly(e);
  }
}

/** An audio or video file's bytes, for transcribing. */
export async function downloadDriveAudio(id: string, maxBytes = 150 * 1024 * 1024): Promise<{ bytes: Uint8Array; name: string; mimeType: string } | null> {
  const c = await client();
  try {
    const meta = await c.request<{ name: string; mimeType: string; size?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=name,mimeType,size&${COMMON}` });
    if (!/^(audio|video)\//.test(meta.data.mimeType)) throw new AssetError(`"${meta.data.name}" isn't an audio or video file.`, 415);
    if (meta.data.size && Number(meta.data.size) > maxBytes) return null;
    const res = await c.request<ArrayBuffer>({ url: `${API}/${encodeURIComponent(id)}?alt=media&${COMMON}`, responseType: "arraybuffer" });
    return { bytes: new Uint8Array(res.data), name: meta.data.name, mimeType: meta.data.mimeType };
  } catch (e) {
    friendly(e);
  }
}

/** A small preview of any Drive file (image, video, PDF), fetched with the service account so viewers don't need Drive access. */
export async function driveThumbnail(id: string, size = 640): Promise<{ bytes: Uint8Array; type: string } | null> {
  const c = await client();
  try {
    const meta = await c.request<{ thumbnailLink?: string; mimeType?: string; size?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=thumbnailLink,mimeType,size&${COMMON}` });
    const link = meta.data.thumbnailLink;
    if (link) {
      // The link ends in =s220 (a size); the host serves any size up to the original.
      const res = await fetch(link.replace(/=s\d+$/, `=s${size}`));
      if (res.ok) return { bytes: new Uint8Array(await res.arrayBuffer()), type: res.headers.get("content-type") ?? "image/jpeg" };
    }
    // No thumbnail from Drive (not made yet, or not fetchable): a picture file can be shown as it is.
    const mime = meta.data.mimeType ?? "";
    if (/^image\/(png|jpe?g|gif|webp)$/.test(mime) && Number(meta.data.size ?? 0) <= 8 * 1024 * 1024) {
      const file = await c.request<ArrayBuffer>({ url: `${API}/${encodeURIComponent(id)}?alt=media&${COMMON}`, responseType: "arraybuffer", timeout: 20_000 });
      return { bytes: new Uint8Array(file.data), type: mime };
    }
    return null;
  } catch (e) {
    friendly(e);
  }
}

/** Each Drive file's real MIME type. "" for a file Drive says is missing or private (so it isn't asked again); files that fail for other reasons are left out. */
export async function fileMimeTypes(ids: string[]): Promise<Map<string, string>> {
  const c = await client();
  const out = new Map<string, string>();
  const queue = [...new Set(ids)];
  await Promise.all(Array.from({ length: 16 }, async () => {
    for (let id = queue.pop(); id; id = queue.pop()) {
      try {
        const r = await c.request<{ mimeType?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=mimeType&${COMMON}`, timeout: 15_000 });
        out.set(id, r.data.mimeType ?? "");
      } catch (e) {
        const status = (e as { response?: { status?: number } })?.response?.status;
        if (status === 404 || status === 403) out.set(id, "");
      }
    }
  }));
  return out;
}

/** A fingerprint of each file's current content (its checksum, else its modified time), to tell when a file was replaced. Files that can't be read are left out. */
export async function fileVersions(ids: string[]): Promise<Map<string, string>> {
  const c = await client();
  const out = new Map<string, string>();
  const queue = [...new Set(ids)];
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let id = queue.pop(); id; id = queue.pop()) {
      try {
        const r = await c.request<{ md5Checksum?: string; modifiedTime?: string }>({ url: `${API}/${encodeURIComponent(id)}?fields=md5Checksum,modifiedTime&${COMMON}`, timeout: 15_000 });
        const v = r.data.md5Checksum ?? r.data.modifiedTime;
        if (v) out.set(id, v);
      } catch { /* leave it flagged: only a confirmed change clears the flag */ }
    }
  }));
  return out;
}

export interface FoundFile { id: string; name: string; mimeType: string; modifiedTime?: string; width?: number; height?: number; seconds?: number }

/** Image and video files whose name contains the concept (every size and month), across the drives the connected account can see. */
export async function findCreativeFiles(conceptKey: string): Promise<FoundFile[]> {
  const c = await client();
  const esc = conceptKey.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = encodeURIComponent(`name contains '${esc}' and trashed = false and (mimeType contains 'image/' or mimeType contains 'video/')`);
  try {
    const fields = encodeURIComponent("files(id,name,mimeType,modifiedTime,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis))");
    type Raw = FoundFile & { imageMediaMetadata?: { width?: number; height?: number }; videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string | number } };
    const r = await c.request<{ files?: Raw[] }>({ url: `${API}?q=${q}&fields=${fields}&pageSize=200&corpora=allDrives&includeItemsFromAllDrives=true&${COMMON}` });
    return (r.data.files ?? []).map((f) => {
      const m = f.videoMediaMetadata ?? f.imageMediaMetadata;
      const ms = Number(f.videoMediaMetadata?.durationMillis);
      return { id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, width: m?.width, height: m?.height, seconds: ms > 0 ? Math.round(ms / 1000) : undefined };
    });
  } catch (e) {
    friendly(e);
  }
}

/** One image or video file by its Drive ID, with its real size and length. */
export async function creativeFileInfo(id: string): Promise<FoundFile> {
  const c = await client();
  try {
    const fields = encodeURIComponent("id,name,mimeType,modifiedTime,imageMediaMetadata(width,height),videoMediaMetadata(width,height,durationMillis)");
    type Raw = FoundFile & { imageMediaMetadata?: { width?: number; height?: number }; videoMediaMetadata?: { width?: number; height?: number; durationMillis?: string | number } };
    const r = await c.request<Raw>({ url: `${API}/${encodeURIComponent(id)}?fields=${fields}&${COMMON}` });
    const f = r.data;
    if (!/^(image|video)\//.test(f.mimeType)) throw new AssetError("That Drive link isn't an image or a video.", 400);
    const m = f.videoMediaMetadata ?? f.imageMediaMetadata;
    const ms = Number(f.videoMediaMetadata?.durationMillis);
    return { id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, width: m?.width, height: m?.height, seconds: ms > 0 ? Math.round(ms / 1000) : undefined };
  } catch (e) {
    friendly(e);
  }
}

export interface VideoFile { id: string; name: string; mimeType: string; modifiedTime?: string; durationMs?: number; width?: number; height?: number; folder: string; link?: string }

/** Every video file in a Drive folder and its subfolders (three levels deep, 500 files at most). */
export async function listVideoFolder(folderId: string): Promise<{ name: string; files: VideoFile[]; truncated: boolean }> {
  const c = await client();
  type Item = { id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string; videoMediaMetadata?: { durationMillis?: string; width?: number; height?: number } };
  try {
    const meta = await c.request<{ name: string; mimeType: string }>({ url: `${API}/${encodeURIComponent(folderId)}?fields=name,mimeType&${COMMON}` });
    if (meta.data.mimeType !== FOLDER) throw new AssetError("That link is a file, not a folder. Paste a Drive folder link.", 400);
    const files: VideoFile[] = [];
    let truncated = false;
    let level: { id: string; path: string }[] = [{ id: folderId, path: "" }];
    for (let depth = 0; depth < 3 && level.length && !truncated; depth += 1) {
      const next: { id: string; path: string }[] = [];
      for (const dir of level) {
        let token = "";
        do {
          const q = encodeURIComponent(`'${dir.id}' in parents and trashed = false and (mimeType contains 'video/' or mimeType = '${FOLDER}')`);
          const r = await c.request<{ files?: Item[]; nextPageToken?: string }>({ url: `${API}?q=${q}&fields=nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,videoMediaMetadata(durationMillis,width,height))&pageSize=200&orderBy=name&includeItemsFromAllDrives=true&${COMMON}${token ? `&pageToken=${token}` : ""}` });
          for (const f of r.data.files ?? []) {
            if (f.mimeType === FOLDER) next.push({ id: f.id, path: dir.path ? `${dir.path} / ${f.name}` : f.name });
            else if (files.length < 500) files.push({ id: f.id, name: f.name, mimeType: f.mimeType, modifiedTime: f.modifiedTime, durationMs: f.videoMediaMetadata?.durationMillis ? Number(f.videoMediaMetadata.durationMillis) : undefined, width: f.videoMediaMetadata?.width, height: f.videoMediaMetadata?.height, folder: dir.path, link: f.webViewLink });
            else truncated = true;
          }
          token = r.data.nextPageToken ?? "";
        } while (token && !truncated);
      }
      level = next;
    }
    return { name: meta.data.name, files, truncated };
  } catch (e) {
    friendly(e);
  }
}

/** Sub-folders of a folder, for routing uploads. */
export async function listSubfolders(parentId: string): Promise<{ id: string; name: string }[]> {
  const c = await client();
  try {
    const q = encodeURIComponent(`'${parentId}' in parents and mimeType = '${FOLDER}' and trashed = false`);
    const res = await c.request<{ files: { id: string; name: string }[] }>({ url: `${API}?q=${q}&fields=files(id,name)&pageSize=200&orderBy=name&includeItemsFromAllDrives=true&${COMMON}` });
    return res.data.files;
  } catch (e) {
    friendly(e);
  }
}

export interface FolderItem { id: string; name: string; mimeType: string; width?: number; height?: number }

/** Every file in a folder (any type, no sub-folders) with its pixel size when Drive knows it, for bulk adding from a folder link. */
export async function listFolderFiles(folderId: string): Promise<{ name: string; items: FolderItem[] }> {
  const c = await client();
  try {
    const meta = await c.request<{ name: string; mimeType: string }>({ url: `${API}/${encodeURIComponent(folderId)}?fields=name,mimeType&${COMMON}` });
    if (meta.data.mimeType !== FOLDER) throw new AssetError("That link is a file, not a folder.", 400);
    const q = encodeURIComponent(`'${folderId}' in parents and mimeType != '${FOLDER}' and trashed = false`);
    const fields = encodeURIComponent("files(id,name,mimeType,imageMediaMetadata(width,height),videoMediaMetadata(width,height))");
    const res = await c.request<{ files: { id: string; name: string; mimeType: string; imageMediaMetadata?: { width?: number; height?: number }; videoMediaMetadata?: { width?: number; height?: number } }[] }>({ url: `${API}?q=${q}&fields=${fields}&pageSize=200&orderBy=name&includeItemsFromAllDrives=true&${COMMON}` });
    return { name: meta.data.name, items: res.data.files.map((f) => { const m = f.imageMediaMetadata ?? f.videoMediaMetadata; return { id: f.id, name: f.name, mimeType: f.mimeType, width: m?.width, height: m?.height }; }) };
  } catch (e) {
    friendly(e);
  }
}

/**
 * Starts a resumable upload straight into a folder and returns the one-time URL the browser PUTs the file to, so
 * large videos never pass through the server. `origin` lets the browser read Drive's reply.
 */
export async function startUpload(o: { name: string; parentId: string; mimeType: string; bytes: number; origin: string }): Promise<string> {
  const c = await client();
  try {
    const res = await c.request({
      url: "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=id",
      method: "POST",
      headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": o.mimeType, "X-Upload-Content-Length": String(o.bytes), Origin: o.origin },
      data: { name: o.name, parents: [o.parentId] },
    });
    const h = res.headers as unknown as { get?: (k: string) => string | null } & Record<string, string>;
    const url = typeof h.get === "function" ? h.get("location") : h.location;
    if (!url) throw new AssetError("Google Drive didn't start the upload.", 502);
    return url;
  } catch (e) {
    const status = (e as { response?: { status?: number } })?.response?.status;
    if (status === 403 || status === 404) throw new AssetError("Ad Studio can't add files to that Drive folder. Reconnect Google under Settings and make sure your account can edit it.", 403);
    if (e instanceof AssetError) throw e;
    throw new AssetError("Google Drive didn't respond. Try again in a moment.", 502);
  }
}
