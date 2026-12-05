type OrientationControl = { lock?: (orientation: string) => Promise<void>; unlock?: () => void };

/** Fullscreen must be requested directly from the player's tap, before any room request. */
export function createHaxballDisplay(doc: Document = document, orientation: OrientationControl = screen.orientation as OrientationControl) {
  let generation = 0;
  let ownedFullscreen = false;
  let ownedOrientation = false;
  let entering = false;
  return {
    async enter(): Promise<string> {
      if (entering) return '';
      entering = true;
      const current = ++generation;
      try {
        if (!doc.fullscreenElement && doc.documentElement.requestFullscreen) {
          try {
            await doc.documentElement.requestFullscreen();
            if (current !== generation) {
              if (doc.fullscreenElement === doc.documentElement) await doc.exitFullscreen().catch(() => {});
              return '';
            }
            ownedFullscreen = true;
          } catch {
            // Installed Android apps may support orientation without browser fullscreen.
          }
        }
        if (current !== generation) return '';
        if (!orientation?.lock) return 'Bu cihazda otomatik döndürme desteklenmiyor. Telefonunu yatay çevir ve ekran döndürme kilidini kontrol et.';
        try {
          await orientation.lock('landscape');
          if (current !== generation) { orientation.unlock?.(); return ''; }
          ownedOrientation = true;
          return '';
        } catch {
          return 'Yatay ekran kilidi uygulanamadı. Telefonun döndürme kilidini kapatıp yatay çevir veya Yatay ekran düğmesine tekrar dokun.';
        }
      } finally { entering = false; }
    },
    release() {
      generation++;
      if (ownedOrientation) { try { orientation?.unlock?.(); } catch {} }
      ownedOrientation = false;
      if (ownedFullscreen && doc.fullscreenElement === doc.documentElement) void doc.exitFullscreen().catch(() => {});
      ownedFullscreen = false;
    },
  };
}
