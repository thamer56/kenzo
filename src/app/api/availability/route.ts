import { NextResponse } from 'next/server';
import { computeAvailableSlots } from '@/lib/booking/availability';
import { createServiceRoleClient, createServerSupabaseClient } from '@/lib/supabase/server';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const barberId = searchParams.get('barberId');
  const serviceId = searchParams.get('serviceId');
  const date = searchParams.get('date');

  if (!barberId || !serviceId || !date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: 'Invalid parameters' }, { status: 400 });
  }

  const supabase = createServiceRoleClient() ?? (await createServerSupabaseClient());
  if (!supabase) {
    return NextResponse.json({ error: 'Database not configured' }, { status: 503 });
  }

  // Always read authoritative barber & service state from DB
  const [{ data: barber }, { data: service }] = await Promise.all([
    supabase
      .from('barbers')
      .select('id, accepts_bookings, is_published, is_validated')
      .eq('id', barberId)
      .maybeSingle(),
    supabase
      .from('services')
      .select('id, duration_minutes, is_active, barber_id')
      .eq('id', serviceId)
      .maybeSingle(),
  ]);

  if (!barber || !barber.is_published || !barber.is_validated || !barber.accepts_bookings) {
    return NextResponse.json({ slots: [], closed: true });
  }
  if (!service || !service.is_active || service.barber_id !== barberId) {
    return NextResponse.json({ error: 'Service not found for this barber' }, { status: 404 });
  }

  const [{ data: workingHours }, { data: breaks }, { data: special }, { data: busy }] =
    await Promise.all([
      supabase.from('working_hours').select('*').eq('barber_id', barberId),
      supabase.from('breaks').select('*').eq('barber_id', barberId),
      supabase
        .from('special_availability')
        .select('*')
        .eq('barber_id', barberId)
        .eq('date', date)
        .maybeSingle(),
      supabase
        .from('appointments')
        .select('starts_at, ends_at, status')
        .eq('barber_id', barberId)
        .eq('appointment_date', date)
        .in('status', ['pending', 'confirmed']),
    ]);

  const slots = computeAvailableSlots({
    date,
    durationMinutes: service.duration_minutes,
    workingHours: workingHours || [],
    breaks: breaks || [],
    specialAvailability: special || null,
    existingAppointments: busy || [],
  });

  return NextResponse.json({ slots, closed: false });
}
