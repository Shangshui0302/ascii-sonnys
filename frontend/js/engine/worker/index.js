// ASCII Sonnys — Dedicated Module Web Worker Entry
import { renderFrame } from "./render-frame.js";

const state = {
  srcPixels: null, // Uint8ClampedArray(outW * outH * 4)
  outW: 0,
  outH: 0,
  atlas: null,
};

self.onmessage = (ev) => {
  const msg = ev.data;
  if (msg.type === 'SET_SOURCE') {
    state.srcPixels = new Uint8ClampedArray(msg.buffer);
    state.outW = msg.outW;
    state.outH = msg.outH;
    self.postMessage({ type: 'SOURCE_READY', version: msg.version });
    return;
  }

  if (msg.type === 'SET_ATLAS') {
    state.atlas = msg.atlas;
    self.postMessage({ type: 'ATLAS_READY', version: msg.version });
    return;
  }

  if (msg.type === 'RENDER') {
    const res = renderFrame(state, msg.config, msg.animTime || 0, msg.paletteHexes || []);
    if (!res) {
      self.postMessage({ type: 'RENDER_EMPTY', jobId: msg.jobId });
      return;
    }
    const transfers = [
      res.outBuf.buffer,
      res.grid.charIdx.buffer,
      res.grid.fgR.buffer,
      res.grid.fgG.buffer,
      res.grid.fgB.buffer,
      res.grid.fgA.buffer,
      res.grid.bgR.buffer,
      res.grid.bgG.buffer,
      res.grid.bgB.buffer,
      res.grid.bgA.buffer,
    ];
    self.postMessage(
      {
        type: 'RENDER_DONE',
        jobId: msg.jobId,
        outBuf: res.outBuf.buffer,
        outW: res.outW,
        outH: res.outH,
        cols: res.cols,
        rows: res.rows,
        elapsedMs: res.elapsedMs,
        grid: res.grid,
      },
      transfers
    );
  }
};
