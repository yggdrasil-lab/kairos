import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  ApiRoutingError,
  createCommitment,
  createCue,
  createFrictionNote,
  createGridBlock,
  deleteCommitment,
  deleteCue,
  deleteException,
  deleteFrictionNote,
  deleteGridBlock,
  extendActiveBlock,
  fetchCommitments,
  fetchCues,
  fetchDaySchedule,
  fetchExceptions,
  fetchFrictionNotes,
  fetchNowNext,
  fetchWeeklyGrid,
  fetchWeeklyReflection,
  getPassiveSignals,
  getVapidPublicKey,
  isApiRoutingError,
  isSessionExpiredError,
  SessionExpiredError,
  subscribePush,
  unsubscribePush,
  updateCommitment,
  updateCue,
  updateGridBlock,
  upsertException,
} from '../api';

function jsonResponse(body: unknown, status = 200, url = 'http://localhost/api/test'): Response {
  const response = new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

function emptyResponse(status = 204, url = 'http://localhost/api/test'): Response {
  const response = new Response(null, { status });
  Object.defineProperty(response, 'url', { value: url });
  return response;
}

function textResponse(
  body: string,
  status: number,
  contentType: string,
  options: { url?: string; statusText?: string; redirected?: boolean } = {}
): Response {
  const headers: Record<string, string> = {};
  if (contentType) headers['content-type'] = contentType;
  const response = new Response(body, {
    status,
    statusText: options.statusText,
    headers,
  });
  if (options.url) Object.defineProperty(response, 'url', { value: options.url });
  if (options.redirected !== undefined) {
    Object.defineProperty(response, 'redirected', { value: options.redirected });
  }
  return response;
}

describe('kairos api client', () => {
  const fetchMock = vi.fn<typeof fetch>();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends cache no-store and builds schedule/grid queries', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ target_date: '2026-04-06', now_minute: 540 }))
      .mockResolvedValueOnce(jsonResponse({ target_date: '2026-04-06', slices: [] }))
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse([]));

    await fetchNowNext('2026-04-06', 540);
    await fetchDaySchedule('2026-04-06');
    await fetchWeeklyGrid();
    await fetchWeeklyGrid(2);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      '/api/schedule/now-next?target_date=2026-04-06&now_minute=540',
      { cache: 'no-store' }
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      '/api/schedule/day?target_date=2026-04-06',
      { cache: 'no-store' }
    );
    expect(fetchMock).toHaveBeenNthCalledWith(3, '/api/weekly-grid', { cache: 'no-store' });
    expect(fetchMock).toHaveBeenNthCalledWith(4, '/api/weekly-grid?day_of_week=2', {
      cache: 'no-store',
    });
  });

  it('handles CRUD mutations and 204 empty responses across resources', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse({ id: 1 }))
      .mockResolvedValueOnce(jsonResponse({ id: 1 }))
      .mockResolvedValueOnce(emptyResponse(204))
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({ id: 2 }))
      .mockResolvedValueOnce(emptyResponse(204));

    await createGridBlock({
      title: 'Deep Work',
      day_of_week: 0,
      start_minute: 540,
      end_minute: 660,
      category: 'deep_work',
      nudge_mode: 'boundary',
    });
    await updateGridBlock(1, { title: 'Updated' });
    await expect(deleteGridBlock(1)).resolves.toBeUndefined();
    await fetchExceptions('2026-04-06');
    await upsertException({ grid_block_id: 1, target_date: '2026-04-06', skipped: true });
    await expect(deleteException(2)).resolves.toBeUndefined();

    expect(fetchMock.mock.calls[0]?.[0]).toBe('/api/weekly-grid/blocks');
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST');
    expect(fetchMock.mock.calls[1]?.[0]).toBe('/api/weekly-grid/blocks/1');
    expect(fetchMock.mock.calls[1]?.[1]?.method).toBe('PATCH');
    expect(fetchMock.mock.calls[2]?.[1]?.method).toBe('DELETE');
    expect(fetchMock.mock.calls[4]?.[1]?.method).toBe('PUT');
  });

  it('covers commitments, cues, friction notes, passive signals, and push routes', async () => {
    fetchMock.mockImplementation(async () => jsonResponse({ ok: true }));

    await fetchCommitments('2026-04-01', '2026-04-07');
    await createCommitment({
      title: 'Call',
      target_date: '2026-04-06',
      start_minute: 600,
      end_minute: 630,
      all_day: false,
      nudge_mode: 'boundary',
    });
    await updateCommitment(3, { title: 'Renamed' });
    await deleteCommitment(3);
    await fetchCues({ active_only: true, grid_block_id: 1, zone_chain: 'Desk' });
    await createCue({ title: 'Water', zone_chain: 'Desk' });
    await updateCue(4, { active: false });
    await deleteCue(4);
    await fetchFrictionNotes({
      start_date: '2026-04-01',
      end_date: '2026-04-07',
      habit_cue_id: 4,
      grid_block_id: 1,
      limit: 20,
    });
    await createFrictionNote({ target_date: '2026-04-06', tag: 'tired', note: 'Slept late' });
    await deleteFrictionNote(5);
    await fetchWeeklyReflection('2026-04-06');
    await getPassiveSignals('2026-04-06');
    await extendActiveBlock({ target_date: '2026-04-06', grid_block_id: 1, minutes: 15 });
    await getVapidPublicKey();
    await subscribePush({ endpoint: 'https://push.example/sub', keys: { p256dh: 'a', auth: 'b' } });
    await unsubscribePush('https://push.example/sub');

    const urls = fetchMock.mock.calls.map((call) => String(call[0]));
    expect(urls).toContain('/api/commitments?start_date=2026-04-01&end_date=2026-04-07');
    expect(urls).toContain('/api/cues?active_only=true&grid_block_id=1&zone_chain=Desk');
    expect(urls).toContain(
      '/api/friction-notes?start_date=2026-04-01&end_date=2026-04-07&habit_cue_id=4&grid_block_id=1&limit=20'
    );
    expect(urls).toContain('/api/friction-notes/reflection?week_start=2026-04-06');
    expect(urls).toContain('/api/cues/passive-signals?target_date=2026-04-06');
    expect(urls).toContain('/api/schedule/extend');
    expect(urls).toContain('/api/push/vapid-public-key');
    expect(urls).toContain('/api/push/subscribe');
    expect(urls).toContain('/api/push/unsubscribe');
  });

  it('throws SessionExpiredError on 401, 403, and Authentik redirect responses', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Unauthorized' }, 401));
    await expect(fetchNowNext('2026-04-06')).rejects.toSatisfy(
      (err: unknown) => isSessionExpiredError(err) && err instanceof SessionExpiredError
    );

    fetchMock.mockResolvedValueOnce(
      textResponse('<html>login</html>', 200, 'text/html', {
        url: 'https://auth.example/outpost.goauthentik.io/start',
        redirected: true,
      })
    );
    await expect(fetchDaySchedule('2026-04-06')).rejects.toThrow(SessionExpiredError);
  });

  it('throws ApiRoutingError on SPA HTML fallthrough and non-JSON 200 responses', async () => {
    fetchMock.mockResolvedValueOnce(textResponse('<!doctype html>', 200, 'text/html'));
    await expect(fetchWeeklyGrid()).rejects.toSatisfy(
      (err: unknown) => isApiRoutingError(err) && err instanceof ApiRoutingError
    );

    fetchMock.mockResolvedValueOnce(textResponse('plain text', 200, 'text/plain'));
    await expect(fetchWeeklyGrid()).rejects.toThrow(/Unexpected non-JSON response/);
  });

  it('extracts FastAPI detail, validation arrays, plain text, and fallback errors', async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse(
        { detail: [{ loc: ['body', 'start_minute'], msg: 'must be >= 0' }] },
        422
      )
    );
    await expect(fetchNowNext('2026-04-06')).rejects.toThrow(
      'Request failed (422): body.start_minute: must be >= 0'
    );

    fetchMock.mockResolvedValueOnce(jsonResponse({ detail: 'Database offline' }, 500));
    await expect(fetchNowNext('2026-04-06')).rejects.toThrow(
      'Request failed (500): Database offline'
    );

    fetchMock.mockResolvedValueOnce(
      textResponse('Bad gateway upstream', 502, 'text/plain')
    );
    await expect(fetchNowNext('2026-04-06')).rejects.toThrow(
      'Request failed (502): Bad gateway upstream'
    );

    fetchMock.mockResolvedValueOnce(
      textResponse('', 503, 'text/plain', { statusText: 'Service Unavailable' })
    );
    await expect(fetchNowNext('2026-04-06')).rejects.toThrow(
      'Request failed (503): Service Unavailable'
    );
  });
});
