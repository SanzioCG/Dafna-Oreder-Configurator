// ADR-029: Vite's import.meta.glob (vitest), typed here because the engine has no Vite types
interface ImportMeta {
  glob<T = unknown>(
    pattern: string,
    options: { eager: true; import: 'default' },
  ): Record<string, T>;
}
