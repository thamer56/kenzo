'use client';

import React, { useEffect, useRef } from 'react';
import type L from 'leaflet';
import { getMapConfig } from '@/lib/geo';

export interface MapBarberMarker {
  id: string;
  slug: string;
  name: string;
  salonName: string;
  lat: number;
  lng: number;
  distanceKm?: number | null;
  rating?: number;
}

interface BarberMapProps {
  center?: [number, number];
  zoom?: number;
  markers?: MapBarberMarker[];
  userPosition?: [number, number] | null;
  pickerPosition?: [number, number] | null;
  onPickPosition?: (lat: number, lng: number) => void;
  heightClass?: string;
}

/**
 * Leaflet + OpenStreetMap wrapper.
 * Supports both search/explore display and GPS location picker mode.
 * Loaded dynamically from client components so SSR is never affected.
 */
export function BarberMap({
  center,
  zoom,
  markers = [],
  userPosition = null,
  pickerPosition = null,
  onPickPosition,
  heightClass = 'h-[420px]',
}: BarberMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const onPickRef = useRef(onPickPosition);
  onPickRef.current = onPickPosition;

  useEffect(() => {
    let active = true;
    const cfg = getMapConfig();

    import('leaflet').then((Leaflet) => {
      if (!active || !containerRef.current || mapRef.current) return;

      const initialCenter = center ?? pickerPosition ?? userPosition ?? cfg.defaultCenter;
      const map = Leaflet.map(containerRef.current, {
        center: initialCenter,
        zoom: zoom ?? cfg.defaultZoom,
        scrollWheelZoom: true,
      });

      Leaflet.tileLayer(cfg.tileUrl, {
        attribution: cfg.attribution,
        maxZoom: 19,
      }).addTo(map);

      const group = Leaflet.layerGroup().addTo(map);
      mapRef.current = map;
      layerGroupRef.current = group;

      if (onPickRef.current) {
        map.on('click', (e: L.LeafletMouseEvent) => {
          onPickRef.current?.(e.latlng.lat, e.latlng.lng);
        });
      }
    });

    return () => {
      active = false;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        layerGroupRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!mapRef.current || !layerGroupRef.current) return;
    let cancelled = false;

    import('leaflet').then((Leaflet) => {
      if (cancelled || !mapRef.current || !layerGroupRef.current) return;
      const group = layerGroupRef.current;
      group.clearLayers();

      const goldPin = Leaflet.divIcon({
        className: '',
        html: `<div style="width:28px;height:28px;border-radius:9999px;background:#d4af37;border:3px solid #08080a;box-shadow:0 4px 12px rgba(212,175,55,0.55);display:flex;align-items:center;justify-content:center;font-weight:900;color:#08080a;font-size:12px;">K</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      if (userPosition) {
        Leaflet.circleMarker(userPosition, {
          radius: 8,
          fillColor: '#38bdf8',
          color: '#08080a',
          weight: 2,
          fillOpacity: 0.95,
        })
          .bindPopup('Position actuelle')
          .addTo(group);
      }

      if (pickerPosition) {
        const marker = Leaflet.marker(pickerPosition, { icon: goldPin, draggable: Boolean(onPickRef.current) }).addTo(group);
        if (onPickRef.current) {
          marker.on('dragend', () => {
            const pos = marker.getLatLng();
            onPickRef.current?.(pos.lat, pos.lng);
          });
        }
        mapRef.current.setView(pickerPosition, Math.max(mapRef.current.getZoom(), 14));
      }

      markers.forEach((m) => {
        const dist = m.distanceKm !== undefined && m.distanceKm !== null ? ` • ${m.distanceKm} km` : '';
        const popupHtml = `
          <div style="min-width:150px;font-family:inherit;">
            <div style="font-weight:800;color:#f0d068;margin-bottom:2px;">${m.salonName || m.name}</div>
            <div style="font-size:12px;color:#d4d1c9;margin-bottom:6px;">${m.name}${dist}</div>
            <a href="/barber/${encodeURIComponent(m.slug)}" style="display:inline-block;padding:4px 10px;border-radius:6px;background:#d4af37;color:#08080a;font-weight:700;font-size:11px;text-decoration:none;">
              Profil & Booking
            </a>
          </div>
        `;
        Leaflet.marker([m.lat, m.lng], { icon: goldPin }).bindPopup(popupHtml).addTo(group);
      });

      if (center && !pickerPosition) {
        mapRef.current.setView(center, zoom ?? mapRef.current.getZoom());
      } else if (markers.length > 0 && !pickerPosition && userPosition) {
        mapRef.current.setView(userPosition, 12);
      } else if (markers.length > 0 && !pickerPosition) {
        const bounds = Leaflet.latLngBounds(markers.map((m) => [m.lat, m.lng]));
        mapRef.current.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [markers, userPosition, pickerPosition, center, zoom]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-[#d4af37]/25 bg-[#121216]`}
    />
  );
}
