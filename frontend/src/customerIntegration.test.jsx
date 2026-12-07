import { clearMetadataCache } from '../../functions/api/metadata-cache.js';
// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { onRequestGet } from '../../functions/api/dashboard.js';
import WindHistory from './WindHistory.jsx';
import ImageSessions from './ImageSessions.jsx';
import { groupImageSessions } from './imageSessions.js';
const env = { IMAGE_SUPABASE_URL: 'https://images.invalid', IMAGE_SUPABASE_SECRET_KEY: 'sb_secret_images', WIND_SUPABASE_URL: 'https://wind.invalid', WIND_SUPABASE_SECRET_KEY: 'sb_secret_wind' };
afterEach(() => { cleanup(); clearMetadataCache(); vi.unstubAllGlobals(); });
it('uses modern keys only as apikey and never derives connectivity from operations', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => new Response(JSON.stringify(String(url).includes('/detections?') ? [] : [{ id: 1, device_id: 'PI5-001', recorded_at: new Date().toISOString(), status: 'SUCCESS' }]))));
  const payload = await (await onRequestGet({ env, request: new Request('https://dashboard.invalid/api/dashboard') })).json();
  expect(payload.health.status).toBe('unknown'); expect(payload.health.last_communication).toBeNull(); expect(payload.health.last_operation).toBeTruthy();
  for (const [, options] of fetch.mock.calls) { expect(options.headers.apikey).toMatch(/^sb_secret_/); expect(options.headers.Authorization).toBeUndefined(); }
});
it('uses the newest valid operation timestamp and keeps historical telemetry from determining connectivity', async () => {
  const windData = { id: 1, device_id: 'PI5-001', recorded_at: '2026-11-30T02:37:00Z', wind_direction: 'N', status: 'SUCCESS' };
  const invalidOperation = { id: 30, device_id: 'PI5-001', recorded_at: '2026-11-30T06:10:00Z', wind_direction: '-', status: 'UNKNOWN' };
  const latestOperation = { id: 29, device_id: 'PI5-001', recorded_at: '2026-11-30T06:35:00Z', wind_direction: 'N', status: 'SUCCESS' };
  const olderOperation = { id: 28, device_id: 'PI5-001', recorded_at: '2026-11-30T04:32:00Z', wind_direction: 'S', status: 'SUCCESS' };
  vi.stubGlobal('fetch', vi.fn(async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/detections')) return new Response('[]');
    if (parsed.pathname.endsWith('/wind_data')) return new Response(JSON.stringify([windData]));
    if (parsed.pathname.endsWith('/wind_operation_logs')) {
      return new Response(JSON.stringify(parsed.searchParams.get('offset') === '1' ? [latestOperation, olderOperation] : [invalidOperation]));
    }
    return new Response('[]');
  }));
  const response = await onRequestGet({ env, request: new Request('https://dashboard.invalid/api/dashboard?include_wind_history=false') });
  const payload = await response.json();
  expect(response.status).toBe(200);
  expect(payload.health.status).toBe('unknown');
  expect(payload.health.last_communication).toBeNull();
  expect(payload.health.last_operation).toBe('2026-11-30T06:35:00.000Z');
  expect(new Date(payload.health.last_operation).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })).toMatch(/30 Nov 2026, 12:05 pm/i);
  const operationQuery = fetch.mock.calls.map(([url]) => new URL(url)).find(parsed => parsed.pathname.endsWith('/wind_operation_logs'));
  expect(operationQuery.searchParams.get('order')).toBe('recorded_at.desc.nullslast,id.desc');
  expect(operationQuery.searchParams.get('offset')).toBe('0');
  expect(operationQuery.searchParams.get('limit')).toBe('1');
});
it('uses the newest timestamp across wind_data and wind_operation_logs when wind_data is more recent', async () => {
  const newerWindData = { id: 2, device_id: 'PI5-001', recorded_at: '2026-12-07T04:35:00Z', wind_direction: 'W', wind_angle: 270, battery_percent: 90, battery_voltage: 13.69, status: 'SUCCESS' };
  const olderOp = { id: 1, device_id: 'PI5-001', recorded_at: '2026-12-07T02:36:00Z', wind_direction: 'NE', wind_angle: 45, battery_percent: 70, battery_voltage: 13.22, status: 'SUCCESS' };
  vi.stubGlobal('fetch', vi.fn(async url => {
    const parsed = new URL(url);
    if (parsed.pathname.endsWith('/detections')) return new Response('[]');
    if (parsed.pathname.endsWith('/wind_data')) return new Response(JSON.stringify([newerWindData]));
    if (parsed.pathname.endsWith('/wind_operation_logs')) return new Response(JSON.stringify([olderOp]));
    return new Response('[]');
  }));
  const payload = await (await onRequestGet({ env, request: new Request('https://dashboard.invalid/api/dashboard?include_wind_history=false') })).json();
  expect(payload.health.last_operation).toBe('2026-12-07T04:35:00.000Z');
  expect(payload.health.fields.wind_direction).toBe('W');
  expect(payload.health.fields.battery_percent).toBe(90);
});
it('isolates HTTP 402 images while returning real wind records without zero image statistics', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => String(url).includes('/detections?') ? new Response('{}', { status: 402 }) : new Response(JSON.stringify([{ id: 1, device_id: 'PI5-001', recorded_at: '2026-11-30T06:35:00Z', wind_direction: 'N', status: 'MOVEMENT_FAILED' }]))));
  const response = await onRequestGet({ env, request: new Request('https://dashboard.invalid/api/dashboard') });
  expect(response.status).toBe(200); const payload = await response.json();
  expect(payload.image_warning).toContain('402'); expect(payload.kpis.images_today).toBeNull(); expect(payload.wind_history[0].status).toBe('MOVEMENT_FAILED');
});
it('renders wind readings, battery, and India time without outcome column, with read-more pagination', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ rows: ['N', 'SE', 'W'].map((wind_direction,id) => ({ id, device_id:'PI5-001', recorded_at: '2026-11-01T20:00:00Z', wind_direction, status:'MOVEMENT_FAILED', actual_pulses:0, target_position:90, final_position:0, battery_voltage:12.5, battery_percent:50 })), devices:['PI5-001'], has_more:true }))));
  render(<WindHistory apiBase="https://dashboard.invalid" />); await screen.findByText('SE');
  expect(screen.queryByText('MOVEMENT_FAILED')).toBeNull(); expect(screen.queryByText('Outcome')).toBeNull();
  expect(screen.getAllByText(/2 Nov 2026, 1:30 am/i).length).toBe(3); expect(screen.queryByText('Actual: 0')).toBeNull(); expect(screen.getAllByText('50%')).toHaveLength(3);
  await waitFor(()=>expect(screen.getByText('Read more').disabled).toBe(false));fireEvent.click(screen.getByText('Read more'));await waitFor(()=>expect(fetch.mock.calls[1][0]).toContain('offset=5'));
});
it('groups sessions by explicit IDs or IST capture day, opens previews and date filters', () => {
  const rows=[{ id:1, device_id:'PI5-001', captured_at:'2026-11-01T20:00:00Z', insect_count:2, original_image_url:'https://images.invalid/a.jpg', thumbnail_url:'https://images.invalid/thumb.jpg' },{ id:2,device_id:'PI5-001',captured_at:'2026-11-02T02:00:00Z',insect_count:0 }];
  expect(groupImageSessions(rows)).toHaveLength(1);
  expect(groupImageSessions(rows.map((row,i)=>({...row,session_id:String(i)})))).toHaveLength(2);
  render(<ImageSessions rows={rows} period={7} />);fireEvent.click(screen.getByText('Open session'));expect(screen.getByText('2 aphids')).toBeTruthy();expect(screen.getByAltText('Original image thumbnail').getAttribute('src')).toBe('https://images.invalid/thumb.jpg');
  fireEvent.change(screen.getByLabelText('Image sessions from date'),{target:{value:'2026-11-03'}});expect(screen.getByText('No captured image sessions for these filters.')).toBeTruthy();
});
