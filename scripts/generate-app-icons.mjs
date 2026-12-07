import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const ROOT = process.cwd();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 0 ? (wx * vx + wy * vy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const cx = ax + t * vx;
  const cy = ay + t * vy;
  return Math.hypot(px - cx, py - cy);
}

function mix(a, b, t) {
  return a + (b - a) * t;
}

function blendOver(dst, src) {
  const sa = src[3];
  if (sa <= 0) return dst;
  const da = dst[3];
  const outA = sa + da * (1 - sa);
  if (outA <= 0) return [0, 0, 0, 0];
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA,
  ];
}

/**
 * Supersampled rasterizer matching public/icon.svg (512x512 coordinate space).
 * Supports full-bleed (for iOS / Apple Touch Icon / Android adaptive) and rounded-square / circle masks.
 */
function renderVitalLiteIcon(size, opts = {}) {
  const { shape = 'full', foregroundOnly = false, scale = 1.0 } = opts;
  const samples = size <= 192 ? 4 : 2;
  const rgba = Buffer.alloc(size * size * 4);

  // Arc spans 680 / (2*pi*144) ≈ 75.16% of circle, starting at -90 deg (12 o'clock) clockwise
  const arcTotalRad = (680 / (2 * Math.PI * 144)) * 2 * Math.PI;
  const startCapX = 256;
  const startCapY = 256 - 144;
  const endAngle = -Math.PI / 2 + arcTotalRad;
  const endCapX = 256 + 144 * Math.cos(endAngle);
  const endCapY = 256 + 144 * Math.sin(endAngle);

  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samples; sy++) {
        for (let sx = 0; sx < samples; sx++) {
          const ux = ((px + (sx + 0.5) / samples) / size) * 512;
          const uy = ((py + (sy + 0.5) / samples) / size) * 512;

          // Map with scale around center (256, 256)
          const x = 256 + (ux - 256) / scale;
          const y = 256 + (uy - 256) / scale;

          // Outer mask alpha
          let maskAlpha = 1;
          if (shape === 'rounded') {
            const rad = 112;
            const cx = Math.max(rad, Math.min(512 - rad, ux));
            const cy = Math.max(rad, Math.min(512 - rad, uy));
            const d = Math.hypot(ux - cx, uy - cy) - rad;
            maskAlpha = d <= 0 ? 1 : 0;
          } else if (shape === 'circle') {
            const d = Math.hypot(ux - 256, uy - 256) - 246;
            maskAlpha = d <= 0 ? 1 : 0;
          }

          if (maskAlpha <= 0) continue;

          let col = [0, 0, 0, 0];
          if (!foregroundOnly) {
            const gt = Math.max(0, Math.min(1, (ux + uy) / 1024));
            col = [mix(15, 30, gt), mix(23, 41, gt), mix(42, 59, gt), 1];
          }

          // Background ring track: r=144, strokeWidth=34 (half=17)
          const rDist = Math.hypot(x - 256, y - 256);
          if (Math.abs(rDist - 144) <= 17) {
            col = blendOver(col, [51, 65, 85, 1]);
          }

          // Progress arc with round caps
          let angleFromTop = Math.atan2(y - 256, x - 256) + Math.PI / 2;
          if (angleFromTop < 0) angleFromTop += Math.PI * 2;
          const onArcBody = Math.abs(rDist - 144) <= 17 && angleFromTop <= arcTotalRad;
          const onStartCap = Math.hypot(x - startCapX, y - startCapY) <= 17;
          const onEndCap = Math.hypot(x - endCapX, y - endCapY) <= 17;
          if (onArcBody || onStartCap || onEndCap) {
            const rt = Math.max(0, Math.min(1, (x + y - 224) / 576));
            col = blendOver(col, [mix(52, 6, rt), mix(211, 182, rt), mix(153, 212, rt), 1]);
          }

          // Checkmark: M188 264 -> (232, 308) -> (324, 208), strokeWidth=32 (half=16)
          const d1 = distToSegment(x, y, 188, 264, 232, 308);
          const d2 = distToSegment(x, y, 232, 308, 324, 208);
          if (Math.min(d1, d2) <= 16) {
            col = blendOver(col, [248, 250, 252, 1]);
          }

          rAcc += col[0] * col[3] * maskAlpha;
          gAcc += col[1] * col[3] * maskAlpha;
          bAcc += col[2] * col[3] * maskAlpha;
          aAcc += col[3] * maskAlpha;
        }
      }

      const inv = 1 / (samples * samples);
      const a = aAcc * inv;
      const idx = (py * size + px) * 4;
      if (a > 0) {
        rgba[idx] = Math.round(Math.min(255, (rAcc * inv) / a));
        rgba[idx + 1] = Math.round(Math.min(255, (gAcc * inv) / a));
        rgba[idx + 2] = Math.round(Math.min(255, (bAcc * inv) / a));
        rgba[idx + 3] = Math.round(Math.min(255, a * 255));
      }
    }
  }

  return encodePng(size, size, rgba);
}

function writeBin(relPath, buf) {
  const full = path.join(ROOT, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buf);
  console.log(`Generated ${relPath} (${buf.length} bytes)`);
}

// 1. Web / PWA / Apple Touch Icons
const icon180 = renderVitalLiteIcon(180, { shape: 'full' });
const icon192 = renderVitalLiteIcon(192, { shape: 'full' });
const icon512 = renderVitalLiteIcon(512, { shape: 'full' });

writeBin('public/icon-180.png', icon180);
writeBin('public/icon-192.png', icon192);
writeBin('public/icon-512.png', icon512);

// 2. iOS App Store / Home Screen Icon (1024x1024 full-bleed)
const icon1024 = renderVitalLiteIcon(1024, { shape: 'full' });
writeBin('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png', icon1024);

// 3. Android Launcher Icons (all densities)
const androidSizes = [
  ['mdpi', 48, 108],
  ['hdpi', 72, 162],
  ['xhdpi', 96, 216],
  ['xxhdpi', 144, 324],
  ['xxxhdpi', 192, 432],
];

for (const [density, legacyPx, fgPx] of androidSizes) {
  writeBin(
    `android/app/src/main/res/mipmap-${density}/ic_launcher.png`,
    renderVitalLiteIcon(legacyPx, { shape: 'rounded' })
  );
  writeBin(
    `android/app/src/main/res/mipmap-${density}/ic_launcher_round.png`,
    renderVitalLiteIcon(legacyPx, { shape: 'circle' })
  );
  writeBin(
    `android/app/src/main/res/mipmap-${density}/ic_launcher_foreground.png`,
    renderVitalLiteIcon(fgPx, { shape: 'full', foregroundOnly: true, scale: 0.66 })
  );
}

// Update Android adaptive launcher background color to match #0f172a
writeBin(
  'android/app/src/main/res/values/ic_launcher_background.xml',
  Buffer.from(
    `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#0F172A</color>\n</resources>\n`,
    'utf8'
  )
);

// 4. iOS WebClip .mobileconfig with embedded 180x180 PNG icon (one-tap standalone app on iPhone)
const icon180Base64 = icon180.toString('base64').replace(/(.{76})/g, '$1\n        ');
const mobileConfig = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>PayloadContent</key>
  <array>
    <dict>
      <key>FullScreen</key>
      <true/>
      <key>Icon</key>
      <data>
        ${icon180Base64}
      </data>
      <key>IgnoreManifestScope</key>
      <false/>
      <key>IsRemovable</key>
      <true/>
      <key>Label</key>
      <string>轻衡健康</string>
      <key>PayloadDescription</key>
      <string>在主屏幕添加轻衡健康独立全屏应用图标</string>
      <key>PayloadDisplayName</key>
      <string>轻衡健康</string>
      <key>PayloadIdentifier</key>
      <string>com.vitallite.health.webclip</string>
      <key>PayloadType</key>
      <string>com.apple.webClip.managed</string>
      <key>PayloadUUID</key>
      <string>E7A8D3C2-9B14-4F6E-A3D1-7C9028F14B01</string>
      <key>PayloadVersion</key>
      <integer>1</integer>
      <key>Precomposed</key>
      <true/>
      <key>URL</key>
      <string>https://vitallite.vitallite-hk.workers.dev/</string>
    </dict>
  </array>
  <key>PayloadDescription</key>
  <string>安装轻衡健康（VitalLite）至 iPhone 主屏幕，全屏独立运行</string>
  <key>PayloadDisplayName</key>
  <string>轻衡健康</string>
  <key>PayloadIdentifier</key>
  <string>com.vitallite.health.profile</string>
  <key>PayloadOrganization</key>
  <string>VitalLite Health</string>
  <key>PayloadRemovalDisallowed</key>
  <false/>
  <key>PayloadType</key>
  <string>Configuration</string>
  <key>PayloadUUID</key>
  <string>B4C18E29-31D6-4A8B-95F0-2E6D71A83C02</string>
  <key>PayloadVersion</key>
  <integer>1</integer>
</dict>
</plist>
`;

writeBin('public/download/vitallite-ios.mobileconfig', Buffer.from(mobileConfig, 'utf8'));
