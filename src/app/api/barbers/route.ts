import { NextResponse } from 'next/server';
import { calculateDistanceKm } from '@/lib/geo';
import { createServiceRoleClient, createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get('q') || '').trim().toLowerCase();
  const region = (searchParams.get('region') || '').trim();
  const latParam = searchParams.get('lat');
  const lngParam = searchParams.get('lng');
  const radiusParam = searchParams.get('radius');

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) {
    return NextResponse.json({ barbers: [], configured: false });
  }

  let query = supabase
    .from('barbers')
    .select(
      `
      id, slug, display_name, bio, salon_name, address, city, region,
      phone, whatsapp_number, cancellation_min_hours, accepts_bookings,
      rating_avg, rating_count, salon_id,
      location:barber_locations(latitude, longitude, full_address, city, region),
      photos:barber_photos(id, public_url, slot_index, caption),
      services:services(id, name, name_ar, name_fr, price, currency, duration_minutes, is_active, category)
    `
    )
    .eq('is_published', true)
    .eq('is_validated', true);

  if (region) {
    query = query.ilike('region', region);
  }

  const { data, error } = await query.order('rating_avg', { ascending: false });
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const userLat = latParam ? Number(latParam) : null;
  const userLng = lngParam ? Number(lngParam) : null;
  const radiusKm = radiusParam ? Number(radiusParam) : null;
  const hasCoords =
    userLat !== null && userLng !== null && Number.isFinite(userLat) && Number.isFinite(userLng);

  const enriched = (data || [])
    .map((b) => {
      const loc = Array.isArray(b.location) ? b.location[0] : b.location;
      const activeServices = (b.services || []).filter((s: { is_active: boolean }) => s.is_active);
      const minPrice = activeServices.length
        ? Math.min(...activeServices.map((s: { price: number }) => Number(s.price)))
        : null;

      let distanceKm: number | null = null;
      if (hasCoords && loc && typeof loc.latitude === 'number' && typeof loc.longitude === 'number') {
        distanceKm = calculateDistanceKm(userLat!, userLng!, loc.latitude, loc.longitude);
      }

      return {
        ...b,
        location: loc || null,
        services: activeServices,
        minPrice,
        distanceKm,
      };
    })
    .filter((b) => {
      if (q) {
        const hay = `${b.display_name} ${b.salon_name} ${b.city} ${b.region} ${b.address}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      if (radiusKm && Number.isFinite(radiusKm) && hasCoords) {
        if (b.distanceKm === null || b.distanceKm > radiusKm) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (hasCoords) {
        if (a.distanceKm !== null && b.distanceKm !== null) return a.distanceKm - b.distanceKm;
        if (a.distanceKm !== null) return -1;
        if (b.distanceKm !== null) return 1;
      }
      return (b.rating_avg || 0) - (a.rating_avg || 0);
    });

  return NextResponse.json({ barbers: enriched, configured: true });
}
