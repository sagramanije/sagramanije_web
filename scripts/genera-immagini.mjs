// Genera le varianti ridimensionate delle immagini statiche in public/.
//
// next.config.ts ha images.unoptimized: true (niente Image Optimization di
// Vercel), quindi next/image serve i file così come sono e non produce srcset.
// Le varianti le prepariamo qui, una volta sola, e i componenti le scelgono
// con srcset/sizes (vedi app/components/illustrazione.tsx).
//
// Va rilanciato solo quando cambia un originale:
//   node scripts/genera-immagini.mjs
import sharp from "sharp";
import { mkdir } from "node:fs/promises";

// Le illustrazioni sono mostrate al massimo a ~620px CSS: 1280px coprono gli
// schermi a densità 2x, 640 e 960 i telefoni.
export const LARGHEZZE_ILLUSTRAZIONI = [640, 960, 1280];

await mkdir("public/illustrazioni", { recursive: true });
for (const nome of ["mercatini-abruzzo", "sagra-abruzzo"]) {
  for (const larghezza of LARGHEZZE_ILLUSTRAZIONI) {
    const destinazione = `public/illustrazioni/${nome}-${larghezza}.webp`;
    const { size } = await sharp(`public/${nome}.webp`)
      .resize({ width: larghezza })
      .webp({ quality: 78, effort: 6 })
      .toFile(destinazione);
    console.log(destinazione, `${Math.round(size / 1024)} KB`);
  }
}

// Il pin del logo è mostrato a ~20px di altezza: 120px bastano fino a 6x.
const { size } = await sharp("public/pin-mark.png")
  .resize({ height: 120 })
  .png({ compressionLevel: 9, palette: true })
  .toFile("public/pin-mark-120.png");
console.log("public/pin-mark-120.png", `${Math.round(size / 1024)} KB`);
