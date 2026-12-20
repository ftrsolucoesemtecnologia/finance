declare module 'qrious' {
  export interface QRiousOptions {
    element?: HTMLElement | HTMLCanvasElement;
    value?: string;
    size?: number;
    level?: 'L' | 'M' | 'Q' | 'H';
    background?: string;
    backgroundAlpha?: number;
    foreground?: string;
    foregroundAlpha?: number;
    padding?: number | null;
    mime?: string;
  }

  export default class QRious {
    constructor(options?: QRiousOptions);
    value: string;
    size: number;
    set(options: QRiousOptions): void;
    toDataURL(mime?: string): string;
  }
}
