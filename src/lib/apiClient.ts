export async function postJson<T = Record<string, unknown>>(
  url: string,
  payload: unknown
): Promise<T> {
  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const rawText = await resp.text();
  const contentType = resp.headers.get('content-type') || '';
  const looksJson =
    contentType.includes('application/json') ||
    rawText.trim().startsWith('{') ||
    rawText.trim().startsWith('[');

  let parsed: Record<string, unknown> | null = null;
  if (looksJson && rawText.trim()) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = null;
    }
  }

  if (!resp.ok) {
    const serverMsg =
      parsed && typeof parsed.error === 'string' && parsed.error.trim()
        ? parsed.error
        : rawText.trim() && !rawText.trim().startsWith('<')
        ? rawText.trim().slice(0, 180)
        : `Request failed (HTTP ${resp.status})`;
    throw new Error(serverMsg);
  }

  if (!parsed) {
    throw new Error(
      'AI service returned a non-JSON response. Please check that the API server and GEMINI_API_KEY are configured.'
    );
  }

  return parsed as T;
}
