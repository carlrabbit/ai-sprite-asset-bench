// Independent APNG reader for test oracles: walks the chunks itself, rebuilds each frame as a
// standalone PNG and decodes it with the test PNG reader. Only the full-canvas, source-blend
// frames the product writes are accepted. Test-only.

import { crc32, deflateSync, inflateSync } from "node:zlib";
import { type Decoded, decodePng } from "./png";

export interface Apng {
  readonly width: number;
  readonly height: number;
  /** 0: forever. */
  readonly plays: number;
  readonly frames: readonly {
    readonly image: Decoded;
    /** Seconds. */
    readonly delay: number;
  }[];
}

const u32 = (n: number): Buffer => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
};
const chunk = (type: string, body: Buffer): Buffer => {
  const head = Buffer.concat([Buffer.from(type, "latin1"), body]);
  return Buffer.concat([u32(body.length), head, u32(crc32(head))]);
};

export function decodeApng(bytes: Uint8Array): Apng {
  const file = Buffer.from(bytes);
  let at = 8;
  let ihdr: Buffer | undefined;
  let count = -1;
  let plays = -1;
  let sequence = 0;
  const frames: { delay: number; data: Buffer[] }[] = [];
  let ended = false;
  while (at < file.length) {
    const length = file.readUInt32BE(at);
    const type = file.toString("latin1", at + 4, at + 8);
    const body = file.subarray(at + 8, at + 8 + length);
    const crc = file.readUInt32BE(at + 8 + length);
    if (crc !== crc32(file.subarray(at + 4, at + 8 + length)))
      throw new Error(`bad CRC in ${type}`);
    at += 12 + length;
    if (type === "IHDR") ihdr = Buffer.from(body);
    else if (type === "acTL") {
      count = body.readUInt32BE(0);
      plays = body.readUInt32BE(4);
    } else if (type === "fcTL" || type === "fdAT") {
      if (body.readUInt32BE(0) !== sequence++)
        throw new Error("APNG sequence numbers out of order");
      if (type === "fdAT") frames.at(-1)?.data.push(body.subarray(4));
      else {
        const full =
          ihdr &&
          body.readUInt32BE(4) === ihdr.readUInt32BE(0) &&
          body.readUInt32BE(8) === ihdr.readUInt32BE(4) &&
          body.readUInt32BE(12) === 0 &&
          body.readUInt32BE(16) === 0;
        if (!full || body[24] !== 0 || body[25] !== 0)
          throw new Error("unexpected frame region, dispose or blend");
        const den = body.readUInt16BE(22) || 100;
        frames.push({ delay: body.readUInt16BE(20) / den, data: [] });
      }
    } else if (type === "IDAT") frames.at(-1)?.data.push(body);
    else if (type === "IEND") ended = true;
  }
  if (!ihdr || !ended || frames.length !== count)
    throw new Error("truncated or inconsistent APNG");
  const header = ihdr;
  return {
    width: header.readUInt32BE(0),
    height: header.readUInt32BE(4),
    plays,
    frames: frames.map((f) => ({
      delay: f.delay,
      image: decodePng(
        Buffer.concat([
          file.subarray(0, 8),
          chunk("IHDR", header),
          chunk("IDAT", deflateSync(inflateSync(Buffer.concat(f.data)))),
          chunk("IEND", Buffer.alloc(0)),
        ]),
      ),
    })),
  };
}
