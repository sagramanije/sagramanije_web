"use client";

import { divIcon, map, marker, tileLayer, type Map, type Marker } from "leaflet";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { CENTRO_ABRUZZO, posizioneInAbruzzo, type PosizioneEvento } from "../../lib/organizzatori";

const icona = divIcon({
  className: "",
  html: '<span class="block h-6 w-6 -rotate-45 rounded-full rounded-bl-none border-2 border-white bg-primary shadow-md"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 24],
});
const PASSO = 0.00015;

export default function MappaLuogo({
  chiave, posizione, inquadratura, scegli,
}: {
  chiave: string;
  posizione: PosizioneEvento | null;
  inquadratura: PosizioneEvento | null;
  scegli: (posizione: PosizioneEvento) => void;
}) {
  const contenitore = useRef<HTMLDivElement>(null);
  const mappa = useRef<Map | null>(null);
  const pin = useRef<Marker | null>(null);
  const [erroreRiquadri, setErroreRiquadri] = useState(false);
  const [avviso, setAvviso] = useState("");

  useEffect(() => {
    if (!contenitore.current) return;
    const istanza = map(contenitore.current, {
      scrollWheelZoom: false,
      maxBounds: [[41.50, 12.90], [43.10, 15.01]],
      minZoom: 8,
    }).setView([CENTRO_ABRUZZO.lat, CENTRO_ABRUZZO.lon], 8);
    mappa.current = istanza;

    tileLayer(`https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodeURIComponent(chiave)}`, {
      maxZoom: 19,
      attribution: '<a href="https://www.geoapify.com/">Geoapify</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).on("tileerror", () => setErroreRiquadri(true))
      .on("tileload", () => setErroreRiquadri(false))
      .addTo(istanza);
    istanza.zoomControl.getContainer()?.querySelector(".leaflet-control-zoom-in")?.setAttribute("aria-label", "Ingrandisci la mappa");
    istanza.zoomControl.getContainer()?.querySelector(".leaflet-control-zoom-out")?.setAttribute("aria-label", "Riduci lo zoom della mappa");

    const ridimensiona = new ResizeObserver(() => istanza.invalidateSize({ pan: false }));
    ridimensiona.observe(contenitore.current);
    const seleziona = (lat: number, lon: number) => {
      if (!posizioneInAbruzzo({ lat, lon })) {
        setAvviso("Scegli un punto in Abruzzo.");
        return false;
      }
      setAvviso("");
      scegli({ lat, lon });
      return true;
    };
    istanza.on("click", ({ latlng }) => seleziona(latlng.lat, latlng.lng));

    pin.current = marker([CENTRO_ABRUZZO.lat, CENTRO_ABRUZZO.lon], {
      icon: icona, draggable: true, keyboard: false,
    });
    pin.current.on("dragend", () => {
      const nuovo = pin.current?.getLatLng();
      if (nuovo && !seleziona(nuovo.lat, nuovo.lng)) pin.current?.setLatLng(primaDelTrascinamento);
    });
    let primaDelTrascinamento = pin.current.getLatLng();
    pin.current.on("dragstart", () => {
      if (pin.current) primaDelTrascinamento = pin.current.getLatLng();
    });

    return () => {
      ridimensiona.disconnect();
      istanza.remove();
      mappa.current = null;
      pin.current = null;
    };
  }, [chiave, scegli]);

  useEffect(() => {
    if (!mappa.current || !pin.current) return;
    if (posizione) pin.current.setLatLng([posizione.lat, posizione.lon]).addTo(mappa.current);
    else pin.current.remove();
  }, [posizione]);

  useEffect(() => {
    if (inquadratura) mappa.current?.setView([inquadratura.lat, inquadratura.lon], 16);
  }, [inquadratura]);

  function sposta(evento: MouseEvent<HTMLButtonElement>) {
    const centro = mappa.current?.getCenter();
    if (!centro) return;
    const base = posizione ?? { lat: centro.lat, lon: centro.lng };
    const lat = Number(evento.currentTarget.dataset.lat ?? 0);
    const lon = Number(evento.currentTarget.dataset.lon ?? 0);
    const prossimo = { lat: base.lat + lat, lon: base.lon + lon };
    if (!posizioneInAbruzzo(prossimo)) {
      setAvviso("Scegli un punto in Abruzzo.");
      return;
    }
    setAvviso("");
    scegli(prossimo);
    mappa.current?.panInside([prossimo.lat, prossimo.lon]);
  }

  return (
    <div className="space-y-3">
      <div
        ref={contenitore}
        role="region"
        aria-label="Mappa del luogo dell’evento"
        className="relative isolate h-64 w-full overflow-hidden rounded-2xl border border-beige bg-beige sm:h-80"
      />
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {posizione ? (
          [
            { nome: "Sposta il segnaposto a nord", simbolo: "↑", lat: PASSO, lon: 0 },
            { nome: "Sposta il segnaposto a ovest", simbolo: "←", lat: 0, lon: -PASSO },
            { nome: "Sposta il segnaposto a sud", simbolo: "↓", lat: -PASSO, lon: 0 },
            { nome: "Sposta il segnaposto a est", simbolo: "→", lat: 0, lon: PASSO },
          ].map(({ nome, simbolo, lat, lon }) => (
            <button type="button" key={nome} aria-label={nome} onClick={sposta} data-lat={lat} data-lon={lon}
              className="min-h-11 min-w-11 rounded-xl border border-beige font-bold hover:bg-beige/50">
              {simbolo}
            </button>
          ))
        ) : (
          <button type="button" onClick={sposta}
            className="min-h-11 rounded-xl border border-beige px-3 font-bold hover:bg-beige/50">
            Metti il segnaposto al centro della mappa
          </button>
        )}
      </div>
      {(avviso || erroreRiquadri) && (
        <p role="status" className="text-sm text-primary-ink">
          {avviso || "La mappa fa fatica a caricarsi. Puoi proseguire con l’indirizzo scritto."}
        </p>
      )}
    </div>
  );
}
