// The package and collection schemas use varints, bytes, and fixed-width fields.
type ProtobufField =
  | { number: number; wire: 0; value: number }
  | { number: number; wire: 1 | 2 | 5; value: Buffer };

export function* protobufFields(bytes: Buffer): Generator<ProtobufField> {
  let offset = 0;
  function readVarint(): bigint {
    let value = BigInt(0);
    for (let shift = 0; shift < 64 && offset < bytes.length; shift += 7) {
      const byte = bytes[offset++];
      if (shift === 63 && byte > 1) break;
      value |= BigInt(byte & 127) << BigInt(shift);
      if (byte < 128) return value;
    }
    throw new Error("Invalid protobuf varint");
  }

  while (offset < bytes.length) {
    const tag = Number(readVarint());
    const number = Math.floor(tag / 8);
    const wire = tag % 8;
    if (number < 1 || number > 0x1fffffff) throw new Error("Invalid protobuf tag");
    if (wire === 0) {
      yield { number, wire, value: Number(readVarint()) };
      continue;
    }
    if (wire !== 1 && wire !== 2 && wire !== 5)
      throw new Error("Invalid protobuf wire type");
    const length = wire === 2 ? Number(readVarint()) : wire === 5 ? 4 : 8;
    if (length > bytes.length - offset) throw new Error("Invalid protobuf field");
    yield { number, wire, value: bytes.subarray(offset, offset + length) };
    offset += length;
  }
}
