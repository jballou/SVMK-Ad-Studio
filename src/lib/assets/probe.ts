/** Pixel size of a picture or video from its own bytes, so a dropped file needs no typing. Other files return nothing. */
export function probe(file: File): Promise<{ w?: number; h?: number }> {
  const url = URL.createObjectURL(file);
  const done = (r: { w?: number; h?: number }) => { URL.revokeObjectURL(url); return r; };
  if (file.type.startsWith("image/")) {
    return new Promise((res) => {
      const img = new Image();
      img.onload = () => res(done({ w: img.naturalWidth, h: img.naturalHeight }));
      img.onerror = () => res(done({}));
      img.src = url;
    });
  }
  if (file.type.startsWith("video/")) {
    return new Promise((res) => {
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => res(done({ w: v.videoWidth, h: v.videoHeight }));
      v.onerror = () => res(done({}));
      v.src = url;
    });
  }
  return Promise.resolve(done({}));
}

export const extOf = (name: string) => /\.([A-Za-z0-9]{1,5})$/.exec(name)?.[1].toLowerCase() ?? "";

/** Sends one file to a Drive upload URL and resolves with the new file's id. */
export function putToDrive(url: string, file: File, onProgress: (sent: number) => void): Promise<string> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", url);
    x.upload.onprogress = (e) => onProgress(e.loaded);
    x.onerror = () => reject(new Error(`Couldn't upload ${file.name}. Check your connection and try again.`));
    x.onload = () => {
      if (x.status < 200 || x.status >= 300) return reject(new Error(`Drive rejected ${file.name} (${x.status}).`));
      try { resolve((JSON.parse(x.responseText) as { id: string }).id); } catch { reject(new Error(`Drive didn't confirm ${file.name}.`)); }
    };
    x.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    x.send(file);
  });
}
