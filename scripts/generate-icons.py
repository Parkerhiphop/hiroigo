#!/usr/bin/env python3
"""Placeholder PWA icons: indigo field, vermillion seal. No third-party deps."""

import math
import struct
import zlib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BG = (30, 53, 95, 255)
SEAL = (194, 65, 45, 255)


def chunk(tag: bytes, data: bytes) -> bytes:
    return (
        struct.pack(">I", len(data))
        + tag
        + data
        + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)
    )


def png(width: int, height: int, rows: list[bytes]) -> bytes:
    raw = b"".join(b"\x00" + row for row in rows)
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(raw, 9))
        + chunk(b"IEND", b"")
    )


def blend(a: tuple[int, int, int, int], b: tuple[int, int, int, int], t: float) -> tuple[int, int, int, int]:
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(4))  # type: ignore[return-value]


def render(size: int, radius_ratio: float) -> bytes:
    rows: list[bytes] = []
    center = (size - 1) / 2
    radius = size * radius_ratio
    for y in range(size):
        row = bytearray()
        for x in range(size):
            acc = [0, 0, 0, 0]
            for sy in (0.25, 0.75):
                for sx in (0.25, 0.75):
                    distance = math.hypot(x + sx - center, y + sy - center)
                    coverage = max(0.0, min(1.0, (radius - distance) / 1.2 + 0.5))
                    color = blend(BG, SEAL, coverage)
                    for index, channel in enumerate(color):
                        acc[index] += channel
            row.extend(round(channel / 4) for channel in acc)
        rows.append(bytes(row))
    return png(size, size, rows)


def main() -> None:
    targets = {
        ROOT / "public/icons/icon-192.png": (192, 0.30),
        ROOT / "public/icons/icon-512.png": (512, 0.30),
        ROOT / "public/icons/icon-maskable-512.png": (512, 0.22),
        ROOT / "public/icons/apple-touch-icon.png": (180, 0.30),
        ROOT / "src/app/icon.png": (32, 0.32),
        ROOT / "src/app/apple-icon.png": (180, 0.30),
    }
    for path, (size, radius) in targets.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(render(size, radius))
        print(path.relative_to(ROOT))


if __name__ == "__main__":
    main()
