"""Small dependency-light procedural mesh + GLB 2.0 writer.

Only numpy is required.  Geometry is authored as real triangle meshes with
outward normals and PBR metallic-roughness materials, then packed into a
single-buffer binary glTF for the browser's GLTFLoader.
"""

from __future__ import annotations

import json
import math
import struct
from contextlib import contextmanager
from typing import Iterable, Sequence

import numpy as np


# --------------------------------------------------------------------------
# colour + matrix helpers
# --------------------------------------------------------------------------

def _srgb_channel(value: float) -> float:
    return value / 12.92 if value <= 0.04045 else ((value + 0.055) / 1.055) ** 2.4


def linear_rgba(hex_colour: str, alpha: float = 1.0) -> list[float]:
    text = hex_colour.lstrip("#")
    if len(text) == 3:
        text = "".join(ch * 2 for ch in text)
    if len(text) != 6:
        raise ValueError(f"Invalid hex colour: {hex_colour!r}")
    rgb = [int(text[i : i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return [round(_srgb_channel(channel), 6) for channel in rgb] + [round(alpha, 6)]


def rot_x(deg: float) -> np.ndarray:
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array([[1, 0, 0], [0, c, -s], [0, s, c]], dtype=np.float64)


def rot_y(deg: float) -> np.ndarray:
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]], dtype=np.float64)


def rot_z(deg: float) -> np.ndarray:
    a = math.radians(deg)
    c, s = math.cos(a), math.sin(a)
    return np.array([[c, -s, 0], [s, c, 0], [0, 0, 1]], dtype=np.float64)


def euler_matrix(rot: Sequence[float]) -> np.ndarray:
    rx, ry, rz = rot
    return rot_z(rz) @ rot_y(ry) @ rot_x(rx)


def align_y_to(direction: Sequence[float]) -> np.ndarray:
    """Rotation taking local +Y onto ``direction``."""
    d = np.asarray(direction, dtype=np.float64)
    norm = float(np.linalg.norm(d))
    if norm < 1e-9:
        return np.eye(3)
    d = d / norm
    up = np.array([0.0, 1.0, 0.0])
    dot = float(np.clip(np.dot(up, d), -1.0, 1.0))
    if dot > 0.999999:
        return np.eye(3)
    if dot < -0.999999:
        return rot_x(180)
    axis = np.cross(up, d)
    axis_norm = np.linalg.norm(axis)
    axis = axis / axis_norm
    angle = math.acos(dot)
    kx, ky, kz = axis
    c, s = math.cos(angle), math.sin(angle)
    v = 1 - c
    return np.array(
        [
            [c + kx * kx * v, kx * ky * v - kz * s, kx * kz * v + ky * s],
            [ky * kx * v + kz * s, c + ky * ky * v, ky * kz * v - kx * s],
            [kz * kx * v - ky * s, kz * ky * v + kx * s, c + kz * kz * v],
        ],
        dtype=np.float64,
    )


def normalize_rows(rows: np.ndarray) -> np.ndarray:
    norms = np.linalg.norm(rows, axis=1, keepdims=True)
    norms = np.where(norms < 1e-12, 1.0, norms)
    return rows / norms


# --------------------------------------------------------------------------
# material specification
# --------------------------------------------------------------------------

def pbr_material(
    name: str,
    colour: str,
    metal: float = 0.0,
    rough: float = 0.68,
    emissive: str | None = None,
    emissive_strength: float = 0.0,
    alpha: float = 1.0,
    double: bool = False,
) -> dict:
    pbr: dict = {
        "baseColorFactor": linear_rgba(colour, alpha),
        "metallicFactor": round(metal, 4),
        "roughnessFactor": round(rough, 4),
    }
    material: dict = {"name": name, "pbrMetallicRoughness": pbr, "doubleSided": double}
    if emissive is not None and emissive_strength > 0:
        linear = linear_rgba(emissive)
        material["emissiveFactor"] = linear[:3]
        # Emissive strength is widely supported by three.js and ignored by
        # simple viewers; the factor itself keeps the glow visible without it.
        material["extensions"] = {"KHR_materials_emissive_strength": {"emissiveStrength": round(emissive_strength, 3)}}
    if alpha < 0.999:
        material["alphaMode"] = "BLEND"
    return material


# --------------------------------------------------------------------------
# builder
# --------------------------------------------------------------------------

class MiniBuilder:
    """Accumulates primitives per material under a simple transform stack."""

    def __init__(self) -> None:
        self.primitive_names: list[str] = []
        self.material_defs: dict[str, dict] = {}
        # material -> lists of (positions, normals, triangles)
        self.chunks: dict[str, list[tuple[np.ndarray, np.ndarray, np.ndarray]]] = {}
        self._stack: list[tuple[np.ndarray, np.ndarray, np.ndarray]] = [
            (np.eye(3), np.zeros(3), np.ones(3))
        ]

    # ---- materials + transform stack ------------------------------------
    def material(self, name: str, colour: str, **kwargs) -> str:
        self.material_defs[name] = pbr_material(name, colour, **kwargs)
        return name

    @contextmanager
    def placed(self, pos: Sequence[float] = (0, 0, 0), rot: Sequence[float] = (0, 0, 0), scale: Sequence[float] = (1, 1, 1)):
        """Compose a local placement (applied in the parent's current frame)."""
        parent_r, parent_p, parent_s = self._stack[-1]
        local_r = euler_matrix(rot)
        local_p = np.asarray(pos, dtype=np.float64)
        local_s = np.asarray(scale, dtype=np.float64)
        # point: parent_r @ (local_r @ (local_s @ v) + local_p) * parent_s? Keep
        # transforms rigid + uniform/nonuniform scale represented as matrix.
        block_r = parent_r @ local_r
        block_p = parent_p + parent_s * (parent_r @ local_p)
        block_s = parent_s * local_s
        self._stack.append((block_r, block_p, block_s))
        try:
            yield
        finally:
            self._stack.pop()

    @contextmanager
    def aligned(self, start: Sequence[float], end: Sequence[float], twist_deg: float = 0.0):
        """Local frame at ``start`` whose +Y points at ``end``."""
        p0 = np.asarray(start, dtype=np.float64)
        p1 = np.asarray(end, dtype=np.float64)
        direction = p1 - p0
        length = float(np.linalg.norm(direction))
        r = align_y_to(direction)
        if twist_deg:
            r = r @ rot_y(twist_deg)
        parent_r, parent_p, parent_s = self._stack[-1]
        self._stack.append((parent_r @ r, parent_p + parent_s * (parent_r @ p0), parent_s))
        try:
            yield length
        finally:
            self._stack.pop()

    def add(self, material: str, positions, normals, triangles) -> None:
        if material not in self.material_defs:
            raise KeyError(f"Unknown material {material!r}")
        pos = np.asarray(positions, dtype=np.float64).reshape(-1, 3)
        nrm = np.asarray(normals, dtype=np.float64).reshape(-1, 3)
        tri = np.asarray(triangles, dtype=np.int64).reshape(-1, 3)
        if len(pos) == 0 or len(tri) == 0:
            return
        if not np.isfinite(pos).all() or not np.isfinite(nrm).all():
            raise ValueError(f"Non-finite geometry for material {material}")
        r, p, s = self._stack[-1]
        pos_world = (pos * s) @ r.T + p
        nrm_local = nrm / s
        nrm_world = normalize_rows(nrm_local @ r.T)
        self.chunks.setdefault(material, []).append((pos_world, nrm_world, tri))

    def normalize_height(self, target_height: float = 1.0) -> None:
        """Uniformly scale/ground all chunks so total height is exact.

        X/Z stay anchored on the sculpted base centre (origin), so equipment
        never shifts the miniature off its board-cell pedestal.
        """
        positions = [chunk[0] for chunks in self.chunks.values() for chunk in chunks]
        if not positions:
            return
        all_pos = np.concatenate(positions, axis=0)
        min_y = float(all_pos[:, 1].min())
        max_y = float(all_pos[:, 1].max())
        span = max_y - min_y
        if span <= 1e-9:
            return
        scale = target_height / span
        for material, chunks in self.chunks.items():
            updated = []
            for pos, nrm, tri in chunks:
                moved = (pos - np.array([0.0, min_y, 0.0])) * scale
                updated.append((moved, nrm, tri))
            self.chunks[material] = updated

    # ---- low level generators (all in local coordinates) ---------------
    def ellipsoid(
        self,
        material: str,
        center: Sequence[float],
        radii: Sequence[float],
        rot: Sequence[float] = (0, 0, 0),
        seg: int = 18,
        rings: int = 10,
    ) -> None:
        cx, cy, cz = center
        rx, ry, rz = radii
        rows, cols = rings + 1, seg + 1
        theta = np.linspace(0.0, 2.0 * math.pi, cols)
        phi = np.linspace(0.0, math.pi, rows)
        sp = np.sin(phi)[:, None]
        cp = np.cos(phi)[:, None]
        ct = np.cos(theta)[None, :]
        st = np.sin(theta)[None, :]
        ux = sp * ct
        uy = np.broadcast_to(cp, (rows, cols))
        uz = sp * st
        local = np.stack([ux * rx, uy * ry, uz * rz], axis=-1).reshape(-1, 3)
        unit = np.stack([ux, uy, uz], axis=-1).reshape(-1, 3)
        r = euler_matrix(rot)
        pos = local @ r.T + np.asarray([cx, cy, cz], dtype=np.float64)
        nrm = unit @ r.T
        idx = []
        for i in range(rings):
            for j in range(seg):
                a = i * cols + j
                b = a + 1
                c = a + cols
                d = c + 1
                if i > 0:
                    idx.append((a, c, b))
                if i < rings - 1:
                    idx.append((b, c, d))
        self.add(material, pos, nrm, idx)

    def lathe(
        self,
        material: str,
        profile: Sequence[Sequence[float]],
        center: Sequence[float] = (0, 0, 0),
        rot: Sequence[float] = (0, 0, 0),
        seg: int = 20,
        scale_xz: Sequence[float] = (1.0, 1.0),
        smooth: bool = True,
        cap_bottom: bool = False,
        cap_top: bool = False,
        start_angle: float = 0.0,
        end_angle: float = 2.0 * math.pi,
    ) -> None:
        prof = np.asarray(profile, dtype=np.float64)
        n = len(prof)
        if n < 2:
            return
        sx, sz = scale_xz
        cols = seg + 1
        theta = np.linspace(start_angle, end_angle, cols)
        ct = np.cos(theta)
        st = np.sin(theta)
        if smooth:
            tangents = np.zeros_like(prof)
            tangents[0] = prof[1] - prof[0]
            tangents[-1] = prof[-1] - prof[-2]
            if n > 2:
                tangents[1:-1] = prof[2:] - prof[:-2]
        pos_rows = []
        nrm_rows = []
        for i, (radius, y) in enumerate(prof):
            dr, dy = tangents[i] if smooth else (0.0, 0.0)
            if not smooth:
                dr, dy = (prof[min(i + 1, n - 1)] - prof[max(i - 1, 0)])
            length = math.hypot(dr, dy)
            if length < 1e-9:
                dr, dy = 0.0, 1.0
            else:
                dr, dy = dr / length, dy / length
            # local normal = (cos * dy, -dr, sin * dy)
            radial = radius
            x = radial * ct * sx
            z = radial * st * sz
            y_row = np.full(cols, y)
            pos_rows.append(np.stack([x, y_row, z], axis=-1))
            nx = ct * dy
            ny = np.full(cols, -dr)
            nz = st * dy
            nrm_rows.append(np.stack([nx, ny, nz], axis=-1))
        # Per-segment tangents when not smooth, to keep hard creases crisp.
        if not smooth:
            pos_all, nrm_all, idx = [], [], []
            base = 0
            for i in range(n - 1):
                r0, y0 = prof[i]
                r1, y1 = prof[i + 1]
                dr, dy = r1 - r0, y1 - y0
                length = math.hypot(dr, dy) or 1.0
                dr, dy = dr / length, dy / length
                for r_value, y_value in ((r0, y0), (r1, y1)):
                    x = r_value * ct * sx
                    z = r_value * st * sz
                    pos_all.append(np.stack([x, np.full(cols, y_value), z], axis=-1))
                    nrm_all.append(np.stack([ct * dy, np.full(cols, -dr), st * dy], axis=-1))
                for j in range(seg):
                    a = base + j
                    b = base + cols + j
                    c = base + j + 1
                    d = base + cols + j + 1
                    idx.append((a, b, c))
                    idx.append((b, d, c))
                base += 2 * cols
            pos = np.concatenate(pos_all, axis=0)
            nrm = np.concatenate(nrm_all, axis=0)
        else:
            pos = np.concatenate(pos_rows, axis=0)
            nrm = np.concatenate(nrm_rows, axis=0)
            idx = []
            for i in range(n - 1):
                for j in range(seg):
                    a = i * cols + j
                    b = (i + 1) * cols + j
                    c = a + 1
                    d = b + 1
                    idx.append((a, b, c))
                    idx.append((b, d, c))
        r = euler_matrix(rot)
        c = np.asarray(center, dtype=np.float64)
        self.add(material, pos @ r.T + c, nrm @ r.T, idx)
        if cap_bottom and prof[0][0] > 1e-6:
            self.disc(material, (center[0], center[1] + prof[0][1], center[2]), prof[0][0], rot=rot, scale_xz=scale_xz, up=False)
        if cap_top and prof[-1][0] > 1e-6:
            self.disc(material, (center[0], center[1] + prof[-1][1], center[2]), prof[-1][0], rot=rot, scale_xz=scale_xz, up=True)

    def disc(
        self,
        material: str,
        center: Sequence[float],
        radius: float,
        rot: Sequence[float] = (0, 0, 0),
        seg: int = 20,
        scale_xz: Sequence[float] = (1.0, 1.0),
        up: bool = True,
    ) -> None:
        sx, sz = scale_xz
        theta = np.linspace(0.0, 2.0 * math.pi, seg, endpoint=False)
        ring = np.stack([radius * sx * np.cos(theta), np.zeros(seg), radius * sz * np.sin(theta)], axis=-1)
        if up:
            pos = np.vstack([np.zeros((1, 3)), ring])
            idx = [(0, (j + 1) % seg + 1, j + 1) for j in range(seg)]
            nrm = np.tile([0.0, 1.0, 0.0], (seg + 1, 1))
        else:
            pos = np.vstack([np.zeros((1, 3)), ring])
            idx = [(0, j + 1, (j + 1) % seg + 1) for j in range(seg)]
            nrm = np.tile([0.0, -1.0, 0.0], (seg + 1, 1))
        r = euler_matrix(rot)
        self.add(material, pos @ r.T + np.asarray(center, dtype=np.float64), nrm @ r.T, idx)
        # NOTE: lathe cap_bottom needs downward-facing caps; disc uses up=True by
        # default.  Callers that care use open lathes or explicit discs.

    def torus(
        self,
        material: str,
        center: Sequence[float],
        major_radius: float,
        minor_radius: float,
        rot: Sequence[float] = (0, 0, 0),
        major_seg: int = 24,
        minor_seg: int = 8,
        scale_xz: Sequence[float] = (1.0, 1.0),
    ) -> None:
        sx, sz = scale_xz
        u = np.linspace(0.0, 2.0 * math.pi, major_seg + 1)
        v = np.linspace(0.0, 2.0 * math.pi, minor_seg + 1)
        cu, su = np.cos(u)[:, None], np.sin(u)[:, None]
        cv, sv = np.cos(v)[None, :], np.sin(v)[None, :]
        rad = major_radius + minor_radius * cv
        px = rad * cu * sx
        py = np.broadcast_to(minor_radius * sv, (major_seg + 1, minor_seg + 1))
        pz = rad * su * sz
        nx = cv * cu
        ny = np.broadcast_to(sv, (major_seg + 1, minor_seg + 1))
        nz = cv * su
        pos = np.stack([px, py, pz], axis=-1).reshape(-1, 3)
        nrm = np.stack([nx, ny, nz], axis=-1).reshape(-1, 3)
        cols = minor_seg + 1
        idx = []
        for i in range(major_seg):
            for j in range(minor_seg):
                a = i * cols + j
                b = a + 1
                c = (i + 1) * cols + j
                d = c + 1
                idx.append((a, b, c))
                idx.append((b, d, c))
        r = euler_matrix(rot)
        self.add(material, pos @ r.T + np.asarray(center, dtype=np.float64), nrm @ r.T, idx)

    def box(
        self,
        material: str,
        center: Sequence[float],
        size: Sequence[float],
        rot: Sequence[float] = (0, 0, 0),
    ) -> None:
        cx, cy, cz = center
        hx, hy, hz = (size[0] / 2.0, size[1] / 2.0, size[2] / 2.0)
        faces = [
            # (+Z)
            ([(-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)], (0, 0, 1)),
            # (-Z)
            ([(hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)], (0, 0, -1)),
            # (+X)
            ([(hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz), (hx, -hy, hz)], (1, 0, 0)),
            # (-X)
            ([(-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (-hx, -hy, -hz)], (-1, 0, 0)),
            # (+Y)
            ([(-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)], (0, 1, 0)),
            # (-Y)
            ([(-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)], (0, -1, 0)),
        ]
        pos, nrm, idx = [], [], []
        for fi, (corners, normal) in enumerate(faces):
            base = fi * 4
            pos.extend(corners)
            nrm.extend([normal] * 4)
            idx.extend([(base, base + 1, base + 2), (base, base + 2, base + 3)])
        r = euler_matrix(rot)
        self.add(material, np.asarray(pos) @ r.T + np.asarray(center), np.asarray(nrm) @ r.T, idx)

    def extrude(
        self,
        material: str,
        points_xy: Sequence[Sequence[float]],
        z0: float,
        z1: float,
        center: Sequence[float] = (0, 0, 0),
        rot: Sequence[float] = (0, 0, 0),
    ) -> None:
        pts = [tuple(map(float, p)) for p in points_xy]
        area = 0.0
        for i in range(len(pts)):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % len(pts)]
            area += x1 * y2 - x2 * y1
        if area < 0:
            pts.reverse()
        n = len(pts)
        cx = sum(p[0] for p in pts) / n
        cy = sum(p[1] for p in pts) / n
        pos, nrm, idx = [], [], []
        # front (z1, +Z)
        base = len(pos)
        pos.append((cx, cy, z1)); nrm.append((0, 0, 1))
        for x, y in pts:
            pos.append((x, y, z1)); nrm.append((0, 0, 1))
        for i in range(n):
            idx.append((base, base + 1 + i, base + 1 + (i + 1) % n))
        # back (z0, -Z)
        base = len(pos)
        pos.append((cx, cy, z0)); nrm.append((0, 0, -1))
        for x, y in pts:
            pos.append((x, y, z0)); nrm.append((0, 0, -1))
        for i in range(n):
            idx.append((base, base + 1 + (i + 1) % n, base + 1 + i))
        # sides
        for i in range(n):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            dx, dy = x2 - x1, y2 - y1
            length = math.hypot(dx, dy) or 1.0
            nx, ny = dy / length, -dx / length
            base = len(pos)
            pos.extend([(x1, y1, z0), (x2, y2, z0), (x2, y2, z1), (x1, y1, z1)])
            nrm.extend([(nx, ny, 0)] * 4)
            idx.extend([(base, base + 1, base + 2), (base, base + 2, base + 3)])
        r = euler_matrix(rot)
        self.add(material, np.asarray(pos) @ r.T + np.asarray(center), np.asarray(nrm) @ r.T, idx)

    def cylinder_between(
        self,
        material: str,
        start: Sequence[float],
        end: Sequence[float],
        r_start: float,
        r_end: float | None = None,
        seg: int = 12,
        cap_start: bool = True,
        cap_end: bool = True,
    ) -> None:
        if r_end is None:
            r_end = r_start
        with self.aligned(start, end) as length:
            if length < 1e-8:
                return
            self.lathe(material, [(r_start, 0.0), (r_end, length)], seg=seg, smooth=True)
            if cap_start and r_start > 1e-6:
                self.disc(material, (0, 0, 0), r_start, rot=(180, 0, 0), seg=seg)  # rotated +Y to -Y
            if cap_end and r_end > 1e-6:
                self.disc(material, (0, length, 0), r_end, seg=seg)

    def limb(
        self,
        material: str,
        start: Sequence[float],
        end: Sequence[float],
        r_start: float,
        r_end: float,
        joint_material: str | None = None,
        joint_scale: float = 1.0,
        seg: int = 10,
    ) -> None:
        self.cylinder_between(material, start, end, r_start, r_end, seg=seg)
        end_p = np.asarray(end, dtype=np.float64)
        self.ellipsoid(joint_material or material, end_p, (r_end * joint_scale,) * 3, seg=seg, rings=6)

    def cape(
        self,
        material: str,
        top_y: float,
        bottom_y: float,
        top_half: float,
        bottom_half: float,
        z_top: float = -0.13,
        z_bottom: float = -0.30,
        wrap: float = 0.10,
        cols: int = 8,
        rows: int = 7,
        center_x: float = 0.0,
        notch: float = 0.0,
    ) -> None:
        """Draped cloth sheet behind the body (double-sided material)."""
        pos, nrm, idx = [], [], []
        for r in range(rows):
            t = r / (rows - 1)
            half = top_half + (bottom_half - top_half) * t
            z_mid = z_top + (z_bottom - z_top) * t
            for c in range(cols):
                u = (c / (cols - 1)) * 2.0 - 1.0
                x = center_x + u * half
                z = z_mid + wrap * (u * u) * (0.35 + 0.65 * t)
                y = top_y + (bottom_y - top_y) * t
                if notch and r == rows - 1:
                    y += notch * (1.0 - abs(u))
                pos.append((x, y, z))
                # smooth normal from local gradient (points backwards/outwards)
                nx = -u * 2.0 * wrap / max(half, 1e-4)
                ny = 0.10 * (t - 0.2)
                nz = -1.0
                nrm.append((nx, ny, nz))
        nrm = normalize_rows(np.asarray(nrm))
        for r in range(rows - 1):
            for c in range(cols - 1):
                a = r * cols + c
                b = a + 1
                cidx = a + cols
                d = cidx + 1
                idx.extend([(a, b, cidx), (b, d, cidx)])
        self.add(material, pos, nrm, idx)


# --------------------------------------------------------------------------
# GLB export
# --------------------------------------------------------------------------

def _pad4(data: bytes, pad_byte: bytes = b"\x00") -> bytes:
    return data + pad_byte * ((4 - len(data) % 4) % 4)


def export_glb(
    builder: MiniBuilder,
    extras: dict,
    generator: str = "Ludo Battle Arena Procedural Miniature Forge 1.0",
) -> tuple[bytes, dict]:
    """Packs accumulated geometry into a binary glTF 2.0 file."""
    material_names = [name for name in builder.material_defs if name in builder.chunks]
    material_index = {name: i for i, name in enumerate(material_names)}
    materials = [builder.material_defs[name] for name in material_names]

    binary = bytearray()
    buffer_views: list[dict] = []
    accessors: list[dict] = []
    primitives: list[dict] = []

    def add_view(data: bytes, target: int) -> int:
        while len(binary) % 4:
            binary.append(0)
        offset = len(binary)
        binary.extend(data)
        buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
        return len(buffer_views) - 1

    total_vertices = 0
    total_triangles = 0
    bounds_min = np.array([math.inf] * 3)
    bounds_max = np.array([-math.inf] * 3)

    for name in material_names:
        chunks = builder.chunks[name]
        pos = np.concatenate([c[0] for c in chunks], axis=0)
        nrm = np.concatenate([c[1] for c in chunks], axis=0)
        tris = []
        offset = 0
        for c_pos, _, t in chunks:
            tris.append(t.astype(np.uint32) + offset)
            offset += len(c_pos)
        indices = np.concatenate(tris, axis=0).astype(np.uint32).reshape(-1)

        pos32 = pos.astype(np.float32)
        nrm32 = nrm.astype(np.float32)
        total_vertices += len(pos32)
        total_triangles += len(indices) // 3
        bounds_min = np.minimum(bounds_min, pos32.min(axis=0))
        bounds_max = np.maximum(bounds_max, pos32.max(axis=0))

        pos_view = add_view(pos32.tobytes(), 34962)
        nrm_view = add_view(nrm32.tobytes(), 34962)
        idx_view = add_view(indices.tobytes(), 34963)
        accessors.extend(
            [
                {
                    "bufferView": pos_view,
                    "componentType": 5126,
                    "count": int(len(pos32)),
                    "type": "VEC3",
                    "min": [float(v) for v in pos32.min(axis=0)],
                    "max": [float(v) for v in pos32.max(axis=0)],
                },
                {
                    "bufferView": nrm_view,
                    "componentType": 5126,
                    "count": int(len(nrm32)),
                    "type": "VEC3",
                },
                {
                    "bufferView": idx_view,
                    "componentType": 5125,
                    "count": int(len(indices)),
                    "type": "SCALAR",
                },
            ]
        )
        a = len(accessors) - 3
        primitives.append(
            {
                "attributes": {"POSITION": a, "NORMAL": a + 1},
                "indices": a + 2,
                "material": material_index[name],
                "mode": 4,
            }
        )

    while len(binary) % 4:
        binary.append(0)

    height = float(bounds_max[1] - bounds_min[1])
    extras_out = dict(extras)
    extras_out.update(
        {
            "format": "glTF 2.0 binary (GLB)",
            "modelStats": {
                "vertices": int(total_vertices),
                "triangles": int(total_triangles),
                "materials": len(materials),
                "primitives": len(primitives),
            },
            "bounds": {
                "min": [round(float(v), 4) for v in bounds_min],
                "max": [round(float(v), 4) for v in bounds_max],
            },
            "height": round(height, 4),
            "up": "+Y",
            "facing": "+Z",
            "origin": "feet/base centre on y=0",
        }
    )

    gltf = {
        "asset": {"version": "2.0", "generator": generator},
        "extensionsUsed": ["KHR_materials_emissive_strength"],
        "scene": 0,
        "scenes": [{"name": extras.get("characterId", "character"), "nodes": [0]}],
        "nodes": [
            {
                "name": extras.get("characterId", "character"),
                "mesh": 0,
                "extras": extras_out,
            }
        ],
        "meshes": [
            {
                "name": extras.get("characterId", "character") + "-mesh",
                "primitives": primitives,
            }
        ],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(binary)}],
    }

    json_bytes = _pad4(json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8"), b" ")
    bin_bytes = _pad4(bytes(binary), b"\x00")
    total_length = 12 + 8 + len(json_bytes) + 8 + len(bin_bytes)
    header = struct.pack("<4sII", b"glTF", 2, total_length)
    json_header = struct.pack("<I4s", len(json_bytes), b"JSON")
    bin_header = struct.pack("<I4s", len(bin_bytes), b"BIN\x00")
    glb = header + json_header + json_bytes + bin_header + bin_bytes
    stats = {
        "bytes": len(glb),
        "vertices": int(total_vertices),
        "triangles": int(total_triangles),
        "materials": len(materials),
        "primitives": len(primitives),
        "height": round(height, 4),
        "boundsMin": [round(float(v), 4) for v in bounds_min],
        "boundsMax": [round(float(v), 4) for v in bounds_max],
    }
    return glb, stats
