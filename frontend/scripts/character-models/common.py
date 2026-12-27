"""Shared material registration and small common utilities."""

from __future__ import annotations

from typing import Iterable, Sequence

from forge_lib import MiniBuilder

# (name, colour, metalness, roughness[, emissive, emissive_strength[, double_sided]])
MaterialSpec = Sequence[object]


def add_materials(b: MiniBuilder, entries: Iterable[MaterialSpec]) -> None:
    for entry in entries:
        name, colour, metal, rough = entry[:4]
        kwargs: dict = {"metal": float(metal), "rough": float(rough)}
        rest = entry[4:]
        if len(rest) >= 2 and rest[0]:
            kwargs["emissive"] = str(rest[0])
            kwargs["emissive_strength"] = float(rest[1])
        if len(rest) >= 3:
            kwargs["double"] = bool(rest[2])
        if len(rest) >= 4:
            kwargs["alpha"] = float(rest[3])
        b.material(str(name), str(colour), **kwargs)


def mark_trim(b: MiniBuilder, material: str, y: float, radius: float, tube: float = 0.014, depth: float = 0.82, segments: int = 24) -> None:
    b.torus(material, (0, y, 0), radius, tube, scale_xz=(1.0, depth), major_seg=segments, minor_seg=7)
