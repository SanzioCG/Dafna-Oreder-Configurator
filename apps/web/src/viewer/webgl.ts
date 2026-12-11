/**
 * WebGL availability (2026-12-11, prod log: "GL_VENDOR = Disabled, Sandboxed = yes"). A browser
 * with hardware acceleration off, a blocked GPU or a sandboxed WebView cannot create a WebGL
 * context; three.js then throws inside <Canvas>. We probe once before mounting the Canvas and
 * show a friendly note instead (the steps and the application form keep working).
 */

/** Thrown by <Scene> when the probe fails; also how a context-creation failure is recognised. */
export class WebGLUnavailableError extends Error {
  constructor() {
    super('WebGL is not available in this browser');
    this.name = 'WebGLUnavailableError';
  }
}

/** True for our own probe error and for three.js "Error creating WebGL context". */
export function isWebGLError(error: unknown): boolean {
  if (error instanceof WebGLUnavailableError) return true;
  return error instanceof Error && /WebGL context/i.test(error.message);
}

let cached: boolean | null = null;

/** Can this browser create a WebGL context? Probed once, the test context released at once. */
export function webglAvailable(): boolean {
  if (cached !== null) return cached;
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as
      WebGLRenderingContext | WebGL2RenderingContext | null;
    cached = gl !== null;
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    cached = false;
  }
  return cached;
}

/** Tests only. */
export function resetWebGLProbe(value: boolean | null = null) {
  cached = value;
}
