/** The parts of EXT_disjoint_timer_query_webgl2 that are used here; TypeScript does not know it. */
interface TimerExtension {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/** Asks the graphics card how long it really worked on a frame. Safari and some phones do not tell. */
export class GpuTimer {
  /** Milliseconds of the last frame that is known, -1 when nobody knows. */
  last = -1;
  private readonly ext: TimerExtension | null;
  /** Asked but not answered yet, the oldest first. An answer takes a few frames. */
  private readonly asked: WebGLQuery[] = [];
  private readonly free: WebGLQuery[] = [];
  private open = false;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExtension | null;
  }

  begin() {
    const { gl, ext, asked, free } = this;
    if (!ext || asked.length > 7) return;
    const query = free.pop() ?? gl.createQuery();
    if (!query) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    asked.push(query);
    this.open = true;
  }

  end() {
    const { gl, ext, asked, free } = this;
    if (!ext) return;
    if (this.open) gl.endQuery(ext.TIME_ELAPSED_EXT);
    this.open = false;
    while (asked.length && gl.getQueryParameter(asked[0], gl.QUERY_RESULT_AVAILABLE)) {
      const query = asked.shift()!;
      // After a change of its clock the card admits that the numbers are worth nothing.
      if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) this.last = (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
      free.push(query);
    }
  }
}
