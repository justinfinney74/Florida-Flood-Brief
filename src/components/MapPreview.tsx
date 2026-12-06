"use client";

import { useEffect, useRef } from "react";

type Props = {
  lat: number;
  lng: number;
  className?: string;
};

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
    return (
      <div
        className={`flex items-center justify-center bg-[#122a34] text-sm text-[#9bb0b8] ${className ?? ""}`}
      >
        Map preview needs NEXT_PUBLIC_MAPBOX_TOKEN — pin at {lat.toFixed(4)}, {lng.toFixed(4)}
      </div>
    );
  }

  return <div ref={ref} className={className} />;
}
