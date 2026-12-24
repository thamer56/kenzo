import { NextResponse } from 'next/server';
import QRCode from 'qrcode';

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  const { searchParams } = new URL(request.url);
  const format = searchParams.get('format') === 'svg' ? 'svg' : 'png';
  const baseUrl = (process.env.NEXT_PUBLIC_APP_URL || new URL(request.url).origin).replace(/\/$/, '');
  const targetUrl = `${baseUrl}/barber/${encodeURIComponent(slug)}`;

  if (format === 'svg') {
    const svg = await QRCode.toString(targetUrl, {
      type: 'svg',
      width: 360,
      margin: 2,
      color: { dark: '#08080a', light: '#f5f3ee' },
    });
    return new NextResponse(svg, {
      headers: {
        'Content-Type': 'image/svg+xml',
        'Cache-Control': 'public, max-age=86400',
      },
    });
  }

  const buffer = await QRCode.toBuffer(targetUrl, {
    type: 'png',
    width: 480,
    margin: 2,
    color: { dark: '#08080a', light: '#f5f3ee' },
  });

  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      'Content-Type': 'image/png',
      'Cache-Control': 'public, max-age=86400',
    },
  });
}
