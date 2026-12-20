// Minimal types for hls.js. The installed package's "exports" map does not
// expose its bundled hls.d.ts, so TypeScript cannot resolve it in some setups.
declare module "hls.js" {
  export interface HlsErrorData {
    fatal?: boolean;
    type?: string;
    details?: string;
  }

  export default class Hls {
    static isSupported(): boolean;
    static readonly Events: {
      MEDIA_ATTACHED: string;
      ERROR: string;
    };
    static readonly ErrorTypes: {
      MEDIA_ERROR: string;
      NETWORK_ERROR: string;
      [key: string]: string;
    };
    constructor(config?: Record<string, unknown>);
    attachMedia(media: HTMLMediaElement): void;
    loadSource(source: string): void;
    recoverMediaError(): void;
    destroy(): void;
    on(event: string, handler: (event: string, data: HlsErrorData) => void): void;
  }
}
