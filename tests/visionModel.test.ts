import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFoodPhoto,
  analyzeWaterPhoto,
  detectModelVisionSupport,
  isModelVisionCapable,
  probeModelVisionSupport,
} from '../src/services/visionService';

test('detectModelVisionSupport recognizes DeepSeek V4 / V4.1 / Flash as multimodal fallback and legacy text-only models as non-vision', () => {
  for (const modelId of ['deepseek-flash', 'deepseek-v4.1-flash', 'deepseek-v4', 'deepseek-v4.1']) {
    const res = detectModelVisionSupport({
      name: 'ybl',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: modelId,
    });
    assert.equal(res.supportsVision, true, `expected ${modelId} fallback to support vision`);
  }

  for (const modelId of ['deepseek-chat', 'deepseek-reasoner', 'deepseek-r1', 'deepseek-v3']) {
    const res = detectModelVisionSupport({
      name: modelId,
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: modelId,
    });
    assert.equal(res.supportsVision, false, `expected ${modelId} fallback to be text-only`);
  }
});

test('isModelVisionCapable respects explicit probe-verified supportsVision boolean', () => {
  assert.equal(
    isModelVisionCapable({
      id: 'm1',
      name: 'custom-ds',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-chat',
      apiKey: 'sk-test',
      supportsVision: true,
    }),
    true
  );

  assert.equal(
    isModelVisionCapable({
      id: 'm2',
      name: 'ds-flash-text-only',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-flash',
      apiKey: 'sk-test',
      supportsVision: false,
    }),
    false
  );
});

test('probeModelVisionSupport actively probes DeepSeek models and trusts real API capability response', async () => {
  const prevFetch = globalThis.fetch;
  let capturedBody: Record<string, unknown> | null = null;

  try {
    // 1. Even a model matching VISION_POSITIVE_RE (e.g. deepseek-flash) is actively probed; if API rejects image_url -> false
    globalThis.fetch = (async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedBody = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      return new Response(
        JSON.stringify({
          error: {
            message:
              'Failed to deserialize the JSON body into the target type: messages[0].content: unknown variant `image_url`, expected `text`',
          },
        }),
        { status: 400 }
      );
    }) as typeof fetch;

    const textOnlyRes = await probeModelVisionSupport({
      id: 'm-ds-no-vision',
      name: 'ybl',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-flash',
      apiKey: 'sk-test',
    });
    assert.equal(textOnlyRes.supportsVision, false);
    assert.equal(textOnlyRes.verified, true);
    assert.ok(capturedBody !== null, 'probe must actually call API');

    // Verify the probe sends a valid 32x32 PNG data URL (not 1x1)
    const messages = (capturedBody as { messages: Array<{ content: Array<{ image_url?: { url: string } }> }> }).messages;
    const url = messages[0].content.find((p) => p.image_url)?.image_url?.url ?? '';
    assert.ok(url.startsWith('data:image/png;base64,'));
    const pngBuf = Buffer.from(url.slice('data:image/png;base64,'.length), 'base64');
    assert.equal(pngBuf.readUInt32BE(16), 32, 'probe PNG width should be 32px');
    assert.equal(pngBuf.readUInt32BE(20), 32, 'probe PNG height should be 32px');

    // 2. Even a model named deepseek-chat is probed; if API accepts image (200 OK) -> true
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: '1' } }] }), {
        status: 200,
      })) as typeof fetch;

    const upgradedRes = await probeModelVisionSupport({
      id: 'm-ds-vision',
      name: 'ds-alias',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-chat',
      apiKey: 'sk-test',
    });
    assert.equal(upgradedRes.supportsVision, true);
    assert.equal(upgradedRes.verified, true);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('probeModelVisionSupport probes Gemini and Anthropic providers and falls back cleanly on auth/network errors', async () => {
  const prevFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  try {
    // Gemini returns vision unsupported error -> false
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({ error: { message: 'This model does not support image input.' } }),
        { status: 400 }
      );
    }) as typeof fetch;

    const geminiRes = await probeModelVisionSupport({
      id: 'm-gem',
      name: 'gem-text',
      provider: 'gemini',
      endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-custom:generateContent',
      model: 'gemini-custom',
      apiKey: 'AIza-test',
    });
    assert.equal(geminiRes.supportsVision, false);
    assert.equal(geminiRes.verified, true);
    assert.ok(calledUrls[0].includes('key=AIza-test'));

    // Anthropic returns 200 OK -> true
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(JSON.stringify({ content: [{ text: '1' }] }), { status: 200 });
    }) as typeof fetch;

    const claudeRes = await probeModelVisionSupport({
      id: 'm-ant',
      name: 'claude-custom',
      provider: 'anthropic',
      endpoint: 'https://api.anthropic.com/v1/messages',
      model: 'claude-sonnet-4-5',
      apiKey: 'sk-ant-test',
    });
    assert.equal(claudeRes.supportsVision, true);
    assert.equal(claudeRes.verified, true);

    // 401 unauthorized -> inconclusive (verified=false), falls back to static detection
    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ error: { message: 'Invalid API key' } }), { status: 401 })) as typeof fetch;

    const authErrRes = await probeModelVisionSupport({
      id: 'm-auth',
      name: 'ybl',
      provider: 'openai_compatible',
      endpoint: 'https://api.deepseek.com/chat/completions',
      model: 'deepseek-flash',
      apiKey: 'sk-bad',
    });
    assert.equal(authErrRes.verified, false);
    assert.equal(authErrRes.supportsVision, true);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('analyzeFoodPhoto and analyzeWaterPhoto defer vision check to real photo scan runtime and throw NO_VISION_SUPPORT on API rejection', async () => {
  const prevFetch = globalThis.fetch;
  let calls = 0;

  const settings = {
    activeModelId: 'm-text',
    enableOpenFoodFacts: false,
    models: [
      {
        id: 'm-text',
        name: 'ds-chat',
        provider: 'openai_compatible' as const,
        endpoint: 'https://api.deepseek.com/chat/completions',
        model: 'deepseek-chat',
        apiKey: 'sk-test',
        supportsVision: false,
      },
    ],
  };

  try {
    // 1. Even if model name looks text-only or had stale supportsVision=false, photo call hits API and returns NO_VISION_SUPPORT on real rejection
    globalThis.fetch = (async () => {
      calls++;
      return new Response(
        JSON.stringify({
          error: {
            message:
              'Failed to deserialize: messages[0].content: invalid type: sequence, expected a string',
          },
        }),
        { status: 400 }
      );
    }) as typeof fetch;

    await assert.rejects(
      () => analyzeFoodPhoto('data:image/jpeg;base64,AA==', 'auto', settings, []),
      /NO_VISION_SUPPORT/
    );
    await assert.rejects(
      () => analyzeWaterPhoto('data:image/jpeg;base64,AA==', settings),
      /NO_VISION_SUPPORT/
    );
    assert.equal(calls, 2, 'must actually invoke API at photo scan time without pre-blocking');
  } finally {
    globalThis.fetch = prevFetch;
  }
});
