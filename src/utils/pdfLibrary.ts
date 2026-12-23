import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

interface NativePiperPreparation {
  prepare(): Promise<{ ready?: boolean }>;
}

const PiperPreparation = registerPlugin<NativePiperPreparation>('PiperTts');

export interface NativePdfFile {
  uri: string;
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
}

interface PdfLibraryPlugin {
  scan(): Promise<{ files: NativePdfFile[]; rootName: string }>;
  selectFolder(): Promise<{ files: NativePdfFile[]; rootName: string }>;
  readPdf(options: { uri: string }): Promise<{ base64: string }>;
  addListener(
    eventName: 'voiceFolderReady',
    listenerFunc: () => void
  ): Promise<PluginListenerHandle>;
}

const NativePdfLibrary = registerPlugin<PdfLibraryPlugin>('PdfLibrary');

export const PdfLibrary = {
  async scan(): Promise<{ files: NativePdfFile[]; rootName: string }> {
    // Register before scan(): Android emits this as soon as the saved folder
    // is available, before it starts walking the folder for PDFs.
    const listener = await NativePdfLibrary.addListener('voiceFolderReady', () => {
      window.dispatchEvent(new CustomEvent('folioVoicePreparation', {
        detail: { stage: 'Starting automatic DaveFX voice preparation from the selected folder' },
      }));
      void PiperPreparation.prepare().then(() => {
        window.dispatchEvent(new CustomEvent('folioVoicePreparation', {
          detail: { stage: 'DaveFX voice ready' },
        }));
      }).catch((error) => {
        const message = error instanceof Error ? error.message : 'Voice preparation could not complete.';
        window.dispatchEvent(new CustomEvent('folioVoicePreparation', {
          detail: { stage: 'Voice preparation failed: ' + message },
        }));
        console.warn('DaveFX voice preparation did not complete:', error);
      });
    });
    try {
      return await NativePdfLibrary.scan();
    } finally {
      await listener.remove();
    }
  },
  async selectFolder(): Promise<{ files: NativePdfFile[]; rootName: string }> {
    const listener = await NativePdfLibrary.addListener('voiceFolderReady', () => {
      window.dispatchEvent(new CustomEvent('folioVoicePreparation', {
        detail: { stage: 'Starting DaveFX preparation from the selected folder' },
      }));
      void PiperPreparation.prepare().catch((error) => {
        const message = error instanceof Error ? error.message : 'Voice preparation could not complete.';
        window.dispatchEvent(new CustomEvent('folioVoicePreparation', {
          detail: { stage: 'Voice preparation failed: ' + message },
        }));
      });
    });
    try {
      return await NativePdfLibrary.selectFolder();
    } finally {
      await listener.remove();
    }
  },
  readPdf(options: { uri: string }): Promise<{ base64: string }> {
    return NativePdfLibrary.readPdf(options);
  },
};

export function canAutoScanDevicePdfs(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function fileFromBase64(base64: string, name: string, lastModified: number): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type: 'application/pdf', lastModified });
}
