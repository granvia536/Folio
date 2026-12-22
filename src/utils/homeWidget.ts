import { Capacitor, registerPlugin } from '@capacitor/core';

interface FolioWidgetPlugin {
  updateWidget(options: {
    bookId: string;
    title: string;
    author: string;
    chapter: number;
    page: number;
    coverBase64?: string;
  }): Promise<void>;
  consumeWidgetLaunch(): Promise<{ bookId?: string }>;
}

export const FolioWidget = registerPlugin<FolioWidgetPlugin>('FolioWidget');

export function canUseFolioWidget(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

/** Creates a small, locally stored cover image for Android RemoteViews. */
export async function makeWidgetCoverBase64(url: string): Promise<string | undefined> {
  try {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.src = url;
    if (typeof image.decode === 'function') {
      await image.decode();
    } else {
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error('Cover image could not be loaded'));
      });
    }

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 768;
    const context = canvas.getContext('2d');
    if (!context || !image.naturalWidth || !image.naturalHeight) return undefined;

    context.fillStyle = '#171C25';
    context.fillRect(0, 0, canvas.width, canvas.height);
    const scale = Math.min(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
    const width = Math.round(image.naturalWidth * scale);
    const height = Math.round(image.naturalHeight * scale);
    context.drawImage(
      image,
      Math.round((canvas.width - width) / 2),
      Math.round((canvas.height - height) / 2),
      width,
      height
    );
    return canvas.toDataURL('image/jpeg', 0.84).split(',')[1];
  } catch {
    // A cover hosted without CORS permission cannot be copied into the widget.
    return undefined;
  }
}
