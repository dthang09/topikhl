export async function GET(req: Request): Promise<Response> {
  const raw = new URL(req.url).searchParams.get('text');
  const text = raw?.trim() ?? '';

  if (!text || text.length > 200) {
    return Response.json({ error: 'bad_request' }, { status: 400 });
  }

  const upstreamUrl = `https://translate.google.com/translate_tts?ie=UTF-8&tl=ko&client=tw-ob&q=${encodeURIComponent(text)}`;

  let upstream: Response;
  try {
    upstream = await fetch(upstreamUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0' },
    });
  } catch {
    return Response.json({ error: 'upstream' }, { status: 502 });
  }

  if (!upstream.ok) {
    return Response.json({ error: 'upstream' }, { status: 502 });
  }

  const audioBuffer = await upstream.arrayBuffer();
  return new Response(audioBuffer, {
    status: 200,
    headers: {
      'Content-Type': 'audio/mpeg',
      'Cache-Control': 'public, max-age=604800, immutable',
    },
  });
}
