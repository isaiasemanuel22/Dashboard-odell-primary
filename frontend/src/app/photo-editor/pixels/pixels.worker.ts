/// <reference lib="webworker" />
import { inpaint } from './inpaint.util';
import type { PixelRequest, PixelResponse } from './protocol';
import { resample, sharpen } from './resample.util';

addEventListener('message', ({ data: request }: MessageEvent<PixelRequest>) => {
  let response: PixelResponse;
  try {
    let data: Uint8ClampedArray;
    if (request.kind === 'inpaint') data = inpaint(request);
    else {
      const { width, height, outWidth, outHeight } = request;
      data = resample(request.data, width, height, outWidth, outHeight);
      sharpen(data, outWidth, outHeight);
    }
    response = { id: request.id, data };
  } catch {
    response = { id: request.id, data: null };
  }
  postMessage(response, response.data ? [response.data.buffer as ArrayBuffer] : []);
});
