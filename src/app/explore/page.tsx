'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Crosshair, MapPin, Navigation, Search, Star } from 'lucide-react';
import { BarberMap, type MapBarberMarker } from '@/components/map/BarberMap';
import { useLanguage } from '@/components/providers/LanguageProvider';
import { SetupBanner } from '@/components/ui/SetupBanner';
import { getDirectionsUrl } from '@/lib/geo';
import { formatMoney } from '@/lib/utils';
import { TUNISIA_REGIONS, type Barber } from '@/types/database';

interface BarberSearchResult extends Barber {
  minPrice?: number | null;
  distanceKm?: number | null;
}

const DISTANCES = [1, 5, 10, 20];

export default function ExplorePage() {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState('');
  const [region, setRegion] = useState('');
  const [radius, setRadius] = useState<number | null>(null);
  const [userPos, setUserPos] = useState<[number, number] | null>(null);
  const [locating, setLocating] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);
  const [barbers, setBarbers] = useState<BarberSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [configured, setConfigured] = useState(true);

  const fetchBarbers = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (query.trim()) params.set('q', query.trim());
      if (region) params.set('region', region);
      if (userPos) {
        params.set('lat', String(userPos[0]));
        params.set('lng', String(userPos[1]));
        if (radius) params.set('radius', String(radius));
      }
      const res = await fetch(`/api/barbers?${params.toString()}`);
      const data = await res.json();
      setConfigured(data.configured !== false);
      setBarbers(data.barbers || []);
    } finally {
      setLoading(false);
    }
  }, [query, region, radius, userPos]);

  useEffect(() => {
    const timer = setTimeout(fetchBarbers, 200);
    return () => clearTimeout(timer);
  }, [fetchBarbers]);

  const handleGeolocate = () => {
    if (!navigator.geolocation) {
      setLocError(t.explore.locationDenied);
      return;
    }
    setLocating(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserPos([pos.coords.latitude, pos.coords.longitude]);
        setLocating(false);
      },
      () => {
        setLocError(t.explore.locationDenied);
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const markers: MapBarberMarker[] = barbers
    .filter((b) => b.location && typeof b.location.latitude === 'number')
    .map((b) => ({
      id: b.id,
      slug: b.slug,
      name: b.display_name,
      salonName: b.salon_name,
      lat: b.location!.latitude,
      lng: b.location!.longitude,
      distanceKm: b.distanceKm,
      rating: b.rating_avg,
    }));

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-extrabold">{t.explore.title}</h1>
        <p className="text-sm text-[#a8a49c]">{t.explore.subtitle}</p>
      </div>

      {!configured && <SetupBanner />}

      {/* Filters */}
      <div className="kenzo-card p-4 space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="md:col-span-2 relative">
            <Search className="h-4 w-4 text-[#76726b] absolute top-1/2 -translate-y-1/2 start-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.explore.searchPlaceholder}
              className="kenzo-input ps-10"
            />
          </div>

          <select
            value={region}
            onChange={(e) => setRegion(e.target.value)}
            className="kenzo-input"
          >
            <option value="">{t.explore.regionPlaceholder}</option>
            {TUNISIA_REGIONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleGeolocate}
            disabled={locating}
            className="gold-btn rounded-xl px-4 py-2.5 text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Crosshair className="h-4 w-4" />
            {locating ? t.explore.locating : t.explore.useLocation}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-[#a8a49c]">{t.explore.distanceFilter}:</span>
          <button
            type="button"
            onClick={() => setRadius(null)}
            className={`rounded-full px-3 py-1 text-xs font-bold border transition-colors cursor-pointer ${
              radius === null
                ? 'border-[#d4af37] bg-[#d4af37]/20 text-[#f0d068]'
                : 'border-white/10 text-[#a8a49c] hover:border-white/25'
            }`}
          >
            {t.explore.allDistances}
          </button>
          {DISTANCES.map((km) => (
            <button
              key={km}
              type="button"
              onClick={() => {
                setRadius(km);
                if (!userPos) handleGeolocate();
              }}
              className={`rounded-full px-3 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                radius === km
                  ? 'border-[#d4af37] bg-[#d4af37]/20 text-[#f0d068]'
                  : 'border-white/10 text-[#a8a49c] hover:border-white/25'
              }`}
            >
              {km} {t.explore.km}
            </button>
          ))}
        </div>

        {locError && <p className="text-xs text-amber-300">{locError}</p>}
      </div>

      {/* Map + List */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <BarberMap
            markers={markers}
            userPosition={userPos}
            center={userPos ?? undefined}
            heightClass="h-[300px] sm:h-[400px] lg:h-[460px]"
          />
        </div>

        <div className="lg:col-span-5 space-y-3 lg:max-h-[460px] lg:overflow-y-auto lg:pe-1">
          {loading ? (
            <div className="kenzo-card p-6 text-center text-sm text-[#a8a49c]">
              {t.dashboard.loading}
            </div>
          ) : barbers.length === 0 ? (
            <div className="kenzo-card p-8 text-center space-y-2">
              <MapPin className="h-8 w-8 text-[#d4af37]/60 mx-auto" />
              <p className="text-sm font-bold text-[#f5f3ee]">{t.explore.noResults}</p>
              <p className="text-xs text-[#a8a49c]">{t.explore.noResultsHint}</p>
            </div>
          ) : (
            barbers.map((b) => (
              <div key={b.id} className="kenzo-card p-4 space-y-3 hover:border-[#d4af37]/45 transition-colors">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-base text-[#f5f3ee]">{b.salon_name || b.display_name}</h3>
                    <p className="text-xs text-[#a8a49c]">{b.display_name}</p>
                    <p className="text-xs text-[#76726b] mt-1 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 text-[#d4af37]" />
                      {b.city}, {b.region}
                      {b.distanceKm !== null && b.distanceKm !== undefined && (
                        <span className="text-[#f0d068] font-bold ms-1">
                          • {b.distanceKm} {t.explore.km}
                        </span>
                      )}
                    </p>
                  </div>

                  <div className="text-end shrink-0">
                    <div className="inline-flex items-center gap-1 text-xs font-bold text-[#f0d068]">
                      <Star className="h-3.5 w-3.5 fill-[#d4af37] text-[#d4af37]" />
                      {Number(b.rating_avg || 0).toFixed(1)}
                      <span className="text-[#76726b]">({b.rating_count || 0})</span>
                    </div>
                    {b.minPrice !== null && b.minPrice !== undefined && (
                      <p className="text-xs font-bold text-[#d4d1c9] mt-1">
                        {locale === 'ar' ? 'ابتداءً من ' : 'Dès '}
                        {formatMoney(b.minPrice, locale)}
                      </p>
                    )}
                  </div>
                </div>

                {b.services && b.services.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {b.services.slice(0, 4).map((s) => (
                      <span
                        key={s.id}
                        className="rounded-md bg-white/5 border border-white/10 px-2 py-0.5 text-[11px] text-[#d4d1c9]"
                      >
                        {s.name_fr || s.name} • {formatMoney(s.price, locale, s.currency)}
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1">
                  <Link
                    href={`/barber/${encodeURIComponent(b.slug)}`}
                    className="gold-btn flex-1 rounded-xl py-2 text-center text-xs"
                  >
                    {t.explore.viewProfile}
                  </Link>
                  {b.location && (
                    <a
                      href={getDirectionsUrl(b.location.latitude, b.location.longitude)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-[#d4d1c9] hover:border-[#d4af37]/50"
                    >
                      <Navigation className="h-3.5 w-3.5 text-[#d4af37]" />
                      {t.explore.directions}
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
