// @vitest-environment jsdom
import React from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import WindHistory from './WindHistory.jsx';
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it('shows direction and customer-friendly 3-column table without Outcome, device, or date controls', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ rows: [
    { id: 1, device_id: 'PI5-001', recorded_at: '2026-11-01T05:00:00Z', wind_direction: 'N', status: 'FAILED', target_position: 30, final_position: 0, required_pulses: 10, actual_pulses: 0, battery_percent: 80, source_label: 'Wind Data' },
    { id: 2, device_id: 'PI5-001', recorded_at: '2026-11-01T06:00:00Z', wind_direction: 'S', status: 'SUCCESS', source: 'wind_operation_logs', source_label: 'Operation Log' },
  ], devices: ['PI5-001'], has_more: true }))));
  render(<WindHistory apiBase="https://dashboard.invalid" />);
  await screen.findByText('Wind Data'); expect(screen.queryByText('Target: 30')).toBeNull(); expect(screen.queryByText('Actual: 0')).toBeNull();
  expect(screen.queryByText('FAILED')).toBeNull(); expect(screen.queryByText('SUCCESS')).toBeNull();
  expect(screen.getAllByRole('columnheader').map(header => header.textContent)).toEqual(['Date / time', 'Wind', 'Battery']);
  expect(screen.queryByText('PI5-001')).toBeNull();
  expect(screen.getByText('Operation Log')).toBeTruthy();
  expect(screen.getByText('80%')).toBeTruthy();
  expect(screen.getByRole('heading', { name: 'Wind history' })).toBeTruthy();
  expect(screen.queryByRole('combobox')).toBeNull();
  expect(screen.queryByLabelText('Wind start date')).toBeNull();
  expect(screen.queryByText('Apply')).toBeNull();
  expect(new URL(fetch.mock.calls[0][0]).searchParams.has('include_devices')).toBe(false);
  await waitFor(() => expect(screen.getByText('Read more').disabled).toBe(false));
  fireEvent.click(screen.getByText('Read more'));
  await waitFor(() => expect(fetch.mock.calls.length).toBe(2));
  expect(fetch.mock.calls[1][0]).toContain('offset=5');
  expect(fetch.mock.calls.every(([url]) => url.includes('/api/wind?'))).toBe(true);
});
it('loads five readings initially and appends five only after Read more', async () => {
  vi.stubGlobal('fetch', vi.fn(async url => {
    const offset = Number(new URL(url).searchParams.get('offset'));
    return new Response(JSON.stringify({ rows: Array.from({ length: 5 }, (_, i) => ({ id: offset + i, wind_direction: `DIR_${offset+i}`, device_id: 'PI5-001' })), has_more: offset === 0 }));
  }));
  render(<WindHistory apiBase="https://dashboard.invalid" />);
  await screen.findByText('DIR_4');
  expect(screen.getAllByRole('row')).toHaveLength(6);
  expect(new URL(fetch.mock.calls[0][0]).searchParams.get('limit')).toBe('5');
  expect(fetch).toHaveBeenCalledTimes(1);
  fireEvent.click(screen.getByText('Read more'));
  await screen.findByText('DIR_9');
  expect(screen.getAllByRole('row')).toHaveLength(11);
  expect(screen.getByText('DIR_0')).toBeTruthy();
  expect(screen.queryByText('Read more')).toBeNull();
  expect(new URL(fetch.mock.calls[1][0]).searchParams.get('offset')).toBe('5');
});
it('renders both sources in descending recorded_at order using IST', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ rows: [
    { id: 1, device_id: 'PI5-001', recorded_at: '2026-11-30T02:37:00Z', wind_direction: 'N', status: 'SUCCESS', source: 'wind_data', source_label: 'Wind Data' },
    { id: 3, device_id: 'PI5-001', recorded_at: '2026-11-30T04:32:00Z', status: 'SUCCESS', source: 'wind_operation_logs', source_label: 'Operation Log' },
    { id: 2, device_id: 'PI5-001', recorded_at: '2026-11-30T06:35:00Z', status: 'SUCCESS', source: 'wind_operation_logs', source_label: 'Operation Log' },
  ], has_more: false }))));
  render(<WindHistory apiBase="https://dashboard.invalid" />);
  await screen.findByText('Wind Data');
  const rows = screen.getAllByRole('row').slice(1);
  expect(rows.map(row => row.querySelector('td').textContent)).toEqual([
    '30 Nov 2026, 12:05 pmOperation Log',
    '30 Nov 2026, 10:02 amOperation Log',
    '30 Nov 2026, 8:07 amWind Data',
  ]);
});
it('suppresses duplicate wind_data entries that match a wind_operation_logs event at the same time', async () => {
  const shared = {
    device_id: 'PI5-001',
    recorded_at: '2026-12-05T10:00:56+05:30',
    wind_direction: 'SE',
    wind_angle: 135,
    battery_percent: 70,
    battery_voltage: 13.34,
    status: 'SUCCESS',
  };
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
    rows: [
      { ...shared, id: 2143, source: 'wind_data', source_label: 'Wind Data' },
      { ...shared, id: 727, source: 'wind_operation_logs', source_label: 'Operation Log' },
    ],
    has_more: false,
  }))));
  render(<WindHistory apiBase="https://dashboard.invalid" />);
  await screen.findByText('Operation Log');
  expect(screen.getAllByRole('row')).toHaveLength(2);
  expect(screen.queryByText('Wind Data')).toBeNull();
});
