import { NextResponse } from 'next/server';
import { createServiceRoleClient, createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  const { data: barber, error } = await supabase
    .from('barbers')
    .select(
      `
      id, slug, display_name, first_name, last_name, bio, salon_name, address, city, region,
      phone, whatsapp_number, cancellation_min_hours, accepts_bookings, rating_avg, rating_count,
      salon_id, is_published, is_validated,
      location:barber_locations(latitude, longitude, full_address, city, region),
      photos:barber_photos(id, public_url, slot_index, caption),
      services:services(id, name, name_ar, name_fr, category, description, price, currency, duration_minutes, is_active, sort_order)
    `
    )
    .eq('slug', slug)
    .eq('is_published', true)
    .eq('is_validated', true)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  if (!barber) {
    return NextResponse.json({ error: 'Barber not found' }, { status: 404 });
  }

  const { data: reviews } = await supabase
    .from('reviews')
    .select('id, rating, comment, created_at')
    .eq('barber_id', barber.id)
    .eq('is_visible', true)
    .order('created_at', { ascending: false })
    .limit(30);

  let salonEmployees: Array<{ id: string; slug: string; display_name: string }> = [];
  if (barber.salon_id) {
    const { data: peers } = await supabase
      .from('barbers')
      .select('id, slug, display_name')
      .eq('salon_id', barber.salon_id)
      .eq('is_published', true)
      .eq('is_validated', true)
      .eq('accepts_bookings', true);
    salonEmployees = peers || [];
  }

  const loc = Array.isArray(barber.location) ? barber.location[0] : barber.location;
  return NextResponse.json({
    barber: {
      ...barber,
      location: loc || null,
      services: (barber.services || [])
        .filter((s: { is_active: boolean }) => s.is_active)
        .sort((a: { sort_order: number }, b: { sort_order: number }) => a.sort_order - b.sort_order),
      photos: (barber.photos || []).sort(
        (a: { slot_index: number }, b: { slot_index: number }) => a.slot_index - b.slot_index
      ),
    },
    reviews: reviews || [],
    salonEmployees,
  });
}
