/** Select the standalone browser demo only when explicitly enabled at build time. */
export const demoMode = import.meta.env.VITE_DEMO_MODE === 'true';
