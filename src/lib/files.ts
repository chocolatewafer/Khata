import { isAndroidApp, isNative } from './native';

/** `saved` is false when nothing was written; `message` is what to tell the person, if anything. */
export interface SaveResult {
  saved: boolean;
  message?: string;
}

/**
 * Saves text as a file. Browsers download it. A WebView can't do that (the click does nothing), so the
 * Android app writes to Documents/Khata and the iPhone app opens the share sheet ("Save to Files").
 */
export async function saveFile(name: string, text: string, mime = 'text/csv'): Promise<SaveResult> {
  if (!isNative()) {
    const url = URL.createObjectURL(new Blob([text], { type: mime }));
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    a.remove();
    // some browsers start the download asynchronously; revoking at once can cancel it
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    return { saved: true };
  }
  const [{ Directory, Encoding, Filesystem }, { Share }] = await Promise.all([import('@capacitor/filesystem'), import('@capacitor/share')]);
  if (isAndroidApp()) {
    try {
      await Filesystem.writeFile({ path: `Khata/${name}`, data: text, directory: Directory.Documents, encoding: Encoding.UTF8, recursive: true });
      return { saved: true, message: 'Saved in Documents, Khata folder' };
    } catch {
      // older Android without storage access: hand it to the share sheet instead
    }
  }
  try {
    const { uri } = await Filesystem.writeFile({ path: name, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
    await Share.share({ title: name, files: [uri] });
    return { saved: true };
  } catch (e) {
    return /cancel/i.test((e as Error).message ?? '') ? { saved: false } : { saved: false, message: 'Couldn’t save the file' };
  }
}
