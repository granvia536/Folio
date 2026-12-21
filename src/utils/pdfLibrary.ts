import { Capacitor, registerPlugin } from '@capacitor/core';

export interface NativePdfFile {
  uri: string;
  name: string;
  relativePath: string;
  size: number;
  lastModified: number;
}

interface PdfLibraryPlugin {
  scan(): Promise<{ files: NativePdfFile[]; rootName: string }>;
  readPdf(options: { uri: string }): Promise<{ base64: string }>;
}

export const PdfLibrary = registerPlugin<PdfLibraryPlugin>('PdfLibrary');

export function canAutoScanDevicePdfs(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
}

export function fileFromBase64(base64: string, name: string, lastModified: number): File {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new File([bytes], name, { type: 'application/pdf', lastModified });
}
