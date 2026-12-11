// @vitest-environment jsdom
import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { ActivityChart } from './App.jsx';

afterEach(cleanup);

function axisLabels(container) {
  return [...container.querySelectorAll('.y-axis-label')].map(label => label.textContent);
}

it.each([
  [5, 1, 5],
  [10, 2, 10],
  [24, 5, 25],
  [30, 5, 30],
])('uses sensible tick intervals and aligned gridlines for a maximum of %i', (maxCount, interval, axisMaximum) => {
  const { container } = render(
    <ActivityChart points={[{ date: '2026-11-01', count: maxCount }]} timezone="Asia/Kolkata" />,
  );
  const labels = [...container.querySelectorAll('.y-axis-label')];
  const gridLines = [...container.querySelectorAll('.grid-line')];

  expect(labels.map(label => label.textContent)).toEqual(
    Array.from({ length: axisMaximum / interval + 1 }, (_, tick) => String(tick * interval)),
  );
  expect(gridLines).toHaveLength(labels.length);
  labels.forEach((label, index) => {
    expect(Number(label.getAttribute('y')) - 4).toBeCloseTo(Number(gridLines[index].getAttribute('y1')));
  });
});

it('recalculates sensible ticks when the data maximum changes', () => {
  const { container, rerender } = render(
    <ActivityChart points={[{ date: '2026-11-01', count: 5 }]} timezone="Asia/Kolkata" />,
  );
  rerender(<ActivityChart points={[{ date: '2026-11-01', count: 30 }]} timezone="Asia/Kolkata" />);

  expect(axisLabels(container)).toEqual(['0', '5', '10', '15', '20', '25', '30']);
  expect(container.querySelector('.activity-chart').getAttribute('viewBox')).toBe('0 0 1180 230');
});

it('draws a smooth curve through each actual marker without adding points', () => {
  const { container } = render(
    <ActivityChart
      points={[
        { date: '2026-11-01', count: 1 },
        { date: '2026-11-02', count: 5 },
        { date: '2026-11-03', count: 3 },
      ]}
      timezone="Asia/Kolkata"
    />,
  );
  const markers = [...container.querySelectorAll('.chart-point')];
  const path = container.querySelector('.chart-line').getAttribute('d');
  const curveSegments = [...path.matchAll(/ C ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+) ([\d.-]+),([\d.-]+)/g)];

  expect(path).toMatch(/^M /);
  expect(curveSegments).toHaveLength(markers.length - 1);
  markers.forEach(marker => {
    expect(path).toContain(`${marker.getAttribute('cx')},${marker.getAttribute('cy')}`);
  });
  curveSegments.forEach((segment, index) => {
    const firstY = Number(markers[index].getAttribute('cy'));
    const lastY = Number(markers[index + 1].getAttribute('cy'));
    const low = Math.min(firstY, lastY);
    const high = Math.max(firstY, lastY);
    [Number(segment[2]), Number(segment[4])].forEach(controlY => {
      expect(controlY).toBeGreaterThanOrEqual(low);
      expect(controlY).toBeLessThanOrEqual(high);
    });
  });
});

it('keeps 15 green and shades only counts above the threshold by value', () => {
  const { container, rerender } = render(
    <ActivityChart
      points={[
        { date: '2026-11-01', count: 15 },
        { date: '2026-11-02', count: 16 },
      ]}
      timezone="Asia/Kolkata"
    />,
  );
  const groups = [...container.querySelectorAll('.chart-point-group')];
  const gradient = container.querySelector('#aphid-count-area-gradient');
  const stops = [...gradient.querySelectorAll('stop')];

  expect(container.querySelector('.chart-area').getAttribute('fill')).toBe('url(#aphid-count-area-gradient)');
  expect(groups[0].querySelector('.chart-point-warning-ring')).toBeNull();
  expect(groups[1].querySelector('.chart-point-warning-ring')).not.toBeNull();
  expect(gradient.getAttribute('gradientUnits')).toBe('userSpaceOnUse');
  expect(Number(gradient.getAttribute('y1'))).toBe(Number(groups[1].querySelector('.chart-point').getAttribute('cy')));
  expect(stops.map(stop => stop.getAttribute('stop-color'))).toEqual([
    '#b31e36',
    '#14803c',
    '#14803c',
  ]);
  expect(stops[1].getAttribute('offset')).toBe('6.25%');

  rerender(
    <ActivityChart
      points={[
        { date: '2026-11-01', count: 0 },
        { date: '2026-11-02', count: 15 },
      ]}
      timezone="Asia/Kolkata"
    />,
  );
  expect(container.querySelector('#aphid-count-area-gradient')).toBeNull();
  expect(container.querySelector('.chart-area').getAttribute('fill')).toBe('#14803c');
  expect(container.querySelectorAll('.chart-point-warning-ring')).toHaveLength(0);
});

it('shows a localized daily-count tooltip on a large hover target and supports one point', () => {
  const { container } = render(
    <ActivityChart points={[{ date: '2026-11-01', count: 12345 }]} timezone="Asia/Kolkata" />,
  );

  const marker = container.querySelector('.chart-point-group');
  expect(marker.querySelector('title')).toBeNull();
  expect(marker.getAttribute('aria-label')).toContain('12,345 aphids');
  expect(container.querySelector('.chart-point-hit-area').getAttribute('r')).toBe('12');
  fireEvent.mouseEnter(marker);

  const tooltip = container.querySelector('[role="tooltip"]');
  expect(tooltip.textContent).toContain('12,345 aphids');
  expect(tooltip.textContent).toContain('1 Nov 2026');
  expect(tooltip.textContent).toContain('Daily total');
  expect(screen.queryByText(/NaN|undefined/)).toBeNull();
});

it('shows only one custom tooltip when hovering between markers', () => {
  const { container } = render(
    <ActivityChart
      points={[
        { date: '2026-11-01', count: 1 },
        { date: '2026-11-02', count: 2 },
      ]}
      timezone="Asia/Kolkata"
    />,
  );
  const markers = container.querySelectorAll('.chart-point-group');

  expect(container.querySelectorAll('.chart-point-group title')).toHaveLength(0);
  fireEvent.mouseEnter(markers[0]);
  expect(container.querySelectorAll('.chart-tooltip')).toHaveLength(1);
  fireEvent.mouseEnter(markers[1]);
  expect(container.querySelectorAll('.chart-tooltip')).toHaveLength(1);
  expect(container.querySelector('.chart-tooltip').textContent).toContain('2 aphids');
});

it('shows an empty state for no points and an integer baseline for zero counts', () => {
  const { rerender, container } = render(<ActivityChart points={[]} timezone="Asia/Kolkata" />);
  expect(screen.getByText('No detection data available yet.')).toBeTruthy();

  rerender(<ActivityChart points={[{ date: '2026-11-01', count: 0 }]} timezone="Asia/Kolkata" />);
  expect(axisLabels(container)).toEqual(['0', '1']);
  expect(Number(container.querySelector('.chart-point').getAttribute('cy'))).toBeGreaterThan(0);
});
