"use client";

import { useEffect, useRef } from "react";

type Props = {
  lat: number;
  lng: number;
  className?: string;
};

/** Mapbox when token present; otherwise OSM embed placeholder (no key). */
export function MapPreview({ lat, lng, className }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const token = process.env.NEXT_PUBLIC_MAPBOX_TOKEN?.trim();

  useEffect(() => {
    if (!ref.current || !token) return;
    let cancelled = false;
    let map: { remove: () => void } | null = null;

    (async () => {
      const mapboxgl = (await import("mapbox-gl")).default;
      if (!document.getElementById("mapbox-gl-css")) {
        const link = document.createElement("link");
        link.id = "mapbox-gl-css";
        link.rel = "stylesheet";
        link.href = "https://api.mapbox.com/mapbox-gl-js/v3.9.0/mapbox-gl.css";
        document.head.appendChild(link);
      }
      if (cancelled || !ref.current) return;
      mapboxgl.accessToken = token;
      map = new mapboxgl.Map({
        container: ref.current,
        style: "mapbox://styles/mapbox/outdoors-v12",
        center: [lng, lat],
        zoom: 13,
        interactive: false,
        attributionControl: false,
      });
      new mapboxgl.Marker({ color: "#2a9d8f" }).setLngLat([lng, lat]).addTo(map as never);
    })();

    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng, token]);

  if (!token) {
    const delta = 0.02;
    const bbox = `${lng - delta},${lat - delta},${lng + delta},${lat + delta}`;
    const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
      bbox,
    )}&layer=mapnik&marker=${lat}%2C${lng}`;
    return (
      <div className={`relative overflow-hidden bg-[#122a34] ${className ?? ""}`}>
        <iframe
          title="Property map"
          src={src}
          className="h-full w-full border-0"
          loading="lazy"
          referrerPolicy="no-referrer-when-downgrade"
        />
        <p className="absolute bottom-2 left-2 rounded bg-[#0b1c24]/85 px-2 py-1 text-[11px] text-[#9bb0b8]">
          OSM placeholder · add NEXT_PUBLIC_MAPBOX_TOKEN for Mapbox
        </p>
      </div>
    );
  }

  return <div ref={ref} className={className} />;
}
