const GITHUB_RELEASE_BASE =
  'https://github.com/akunzaizher/health/releases/download/latest';

const RELEASE_ASSETS = {
  '/download/android.apk': {
    upstream: `${GITHUB_RELEASE_BASE}/VitalLite-Health-Android.apk`,
    contentType: 'application/vnd.android.package-archive',
    filename: 'VitalLite-Health-Android.apk',
  },
  '/download/ios.ipa': {
    upstream: `${GITHUB_RELEASE_BASE}/VitalLite-Health-iOS.ipa`,
    contentType: 'application/octet-stream',
    filename: 'VitalLite-Health-iOS.ipa',
  },
};

async function streamReleaseAsset(request, asset) {
  const upstreamMethod = request.method === 'HEAD' ? 'HEAD' : 'GET';
  const upstream = await fetch(asset.upstream, {
    method: upstreamMethod,
    redirect: 'follow',
    headers: { 'User-Agent': 'VitalLite-Worker/1.0' },
  });

  if (!upstream.ok) {
    return new Response('安装包正在构建中，请稍候 1~2 分钟后刷新重试。', {
      status: 503,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }

  const headers = new Headers();
  headers.set('Content-Type', asset.contentType);
  headers.set('Content-Disposition', `attachment; filename="${asset.filename}"`);
  headers.set('Cache-Control', 'public, max-age=300');
  headers.set('X-Content-Type-Options', 'nosniff');
  const contentLength = upstream.headers.get('content-length');
  if (contentLength) {
    headers.set('Content-Length', contentLength);
  }

  return new Response(upstreamMethod === 'HEAD' ? null : upstream.body, {
    status: 200,
    headers,
  });
}

async function handleStatusJson() {
  try {
    const res = await fetch(
      'https://api.github.com/repos/akunzaizher/health/releases/tags/latest',
      {
        headers: {
          'User-Agent': 'VitalLite-Worker/1.0',
          Accept: 'application/vnd.github+json',
        },
        cf: { cacheTtl: 60, cacheEverything: true },
      }
    );
    if (!res.ok) {
      return Response.json(
        { apkReady: false, ipaReady: false },
        { headers: { 'Cache-Control': 'no-store' } }
      );
    }
    const data = await res.json();
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const apk = assets.find((a) => a.name === 'VitalLite-Health-Android.apk');
    const ipa = assets.find((a) => a.name === 'VitalLite-Health-iOS.ipa');
    return Response.json(
      {
        apkReady: Boolean(apk),
        apkSizeMb: apk ? (apk.size / (1024 * 1024)).toFixed(1) : null,
        ipaReady: Boolean(ipa),
        ipaSizeMb: ipa ? (ipa.size / (1024 * 1024)).toFixed(1) : null,
        updatedAt: data.published_at || null,
      },
      { headers: { 'Cache-Control': 'public, max-age=60' } }
    );
  } catch {
    return Response.json(
      { apkReady: false, ipaReady: false },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (pathname === '/download' || pathname === '/download/') {
      const target = new URL('/download.html', url.origin);
      const res = await env.ASSETS.fetch(new Request(target.toString(), request));
      const headers = new Headers(res.headers);
      headers.set('Cache-Control', 'public, max-age=60');
      return new Response(res.body, { status: res.status, headers });
    }

    if (pathname === '/download/status.json') {
      return handleStatusJson();
    }

    if (pathname === '/download/vitallite-ios.mobileconfig') {
      const res = await env.ASSETS.fetch(request);
      if (!res.ok) return res;
      const headers = new Headers(res.headers);
      headers.set('Content-Type', 'application/x-apple-aspen-config; charset=utf-8');
      headers.set(
        'Content-Disposition',
        'attachment; filename="VitalLite-Health-iOS.mobileconfig"'
      );
      headers.set('Cache-Control', 'public, max-age=300');
      return new Response(res.body, { status: res.status, headers });
    }

    const releaseAsset = RELEASE_ASSETS[pathname];
    if (releaseAsset) {
      return streamReleaseAsset(request, releaseAsset);
    }

    return env.ASSETS.fetch(request);
  },
};
