import '@testing-library/jest-dom/vitest';

// jsdom lacks URL.createObjectURL, and Vitest's compat shim cannot read
// jsdom 31.3 Blob internals — stub both for the download-path tests.
URL.createObjectURL = () => 'blob:mock';
URL.revokeObjectURL = () => {};

// Recharts ResponsiveContainer requires ResizeObserver in jsdom
if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}
