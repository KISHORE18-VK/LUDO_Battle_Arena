"""Shared sculpting helpers for the procedural 3D miniatures.

All coordinates are in miniature-design units (roughly one unit tall before
final normalisation), +Y up, +Z the front of the character.  Every helper
emits real triangle geometry into a ``MiniBuilder``.
"""

from __future__ import annotations

import math
from typing import Sequence

from forge_lib import MiniBuilder

BASE_TOP = 0.078


def pedestal(b: MiniBuilder, rim: str, top: str, accent: str, radius: float = 0.27) -> None:
    """Tabletop-style round base with a house-colour rim and inner top."""
    outer = radius
    b.lathe(
        rim,
        [
            (outer * 0.90, 0.0),
            (outer, 0.018),
            (outer, 0.052),
            (outer * 0.95, 0.070),
        ],
        seg=28,
        smooth=True,
    )
    b.disc(top, (0, 0.070, 0), outer * 0.93, seg=28)
    b.torus(rim, (0, 0.056, 0), outer * 0.985, 0.012, major_seg=28, minor_seg=8)
    # decorative inner ring + four cardinal studs
    b.torus(accent, (0, 0.073, 0), outer * 0.74, 0.006, major_seg=24, minor_seg=6)
    for k in range(4):
        a = k * math.pi / 2 + math.pi / 4
        b.ellipsoid(
            accent,
            (math.cos(a) * outer * 0.84, 0.071, math.sin(a) * outer * 0.84),
            (0.017, 0.009, 0.017),
            seg=10,
            rings=5,
        )


def arm(
    b: MiniBuilder,
    shoulder: Sequence[float],
    elbow: Sequence[float],
    wrist: Sequence[float],
    *,
    upper_mat: str,
    lower_mat: str,
    hand_mat: str,
    r_upper: float = 0.050,
    r_elbow: float = 0.044,
    r_wrist: float = 0.039,
    joint_mat: str | None = None,
    hand_scale: float = 1.0,
) -> None:
    """Two-segment arm with an elbow joint and an ellipsoid hand."""
    b.cylinder_between(upper_mat, shoulder, elbow, r_upper, r_elbow, seg=10)
    b.ellipsoid(joint_mat or upper_mat, shoulder, (r_upper * 1.12,) * 3, seg=10, rings=6)
    b.ellipsoid(joint_mat or lower_mat, elbow, (r_elbow * 1.08,) * 3, seg=10, rings=6)
    b.cylinder_between(lower_mat, elbow, wrist, r_elbow * 0.95, r_wrist, seg=10)
    b.ellipsoid(
        hand_mat,
        wrist,
        (0.044 * hand_scale, 0.048 * hand_scale, 0.044 * hand_scale),
        seg=10,
        rings=6,
    )


def torso_lathe(b: MiniBuilder, material: str, hip_y: float, torso_h: float, spec: dict) -> None:
    s = spec.get("bulk", 1.0)
    depth = spec.get("depth", 0.78)
    profile = [
        (spec["hip_r"] * s, hip_y - 0.015),
        (spec["waist_r"] * s, hip_y + torso_h * 0.32),
        (spec["chest_r"] * s, hip_y + torso_h * 0.68),
        (spec["shoulder_r"] * s, hip_y + torso_h * 0.94),
        (spec["neck_r"] * s, hip_y + torso_h),
    ]
    b.lathe(material, profile, seg=20, scale_xz=(1.0, depth), cap_bottom=True, cap_top=True)


def humanoid_frame(
    b: MiniBuilder,
    spec: dict,
    *,
    torso_mat: str,
    leg_mat: str,
    boot_mat: str,
    belt_mat: str,
    buckle_mat: str | None = None,
) -> dict:
    """Builds legs, torso, belt and neck; returns joint anchors.

    Callers add the head, arms, outfit layers and role equipment so each
    miniature can strike a readable pose for its role.
    """
    s = spec.get("bulk", 1.0)
    depth = spec.get("depth", 0.78)
    leg_len = spec.get("leg_len", 0.34)
    torso_h = spec.get("torso_h", 0.32)
    shoulder_w = spec.get("shoulder_w", 0.34)
    hip_r = spec.get("hip_r", 0.14) * s
    boot_r = spec.get("boot_r", 0.060) * s
    y0 = BASE_TOP

    hip_y = y0 + leg_len
    shoulder_y = hip_y + torso_h * 0.86
    neck_y = hip_y + torso_h
    head_scale = spec.get("head_scale", (1.0, 1.0, 1.0))
    head_r = (
        spec.get("head_r", 0.115) * head_scale[0],
        spec.get("head_r", 0.115) * 1.16 * head_scale[1],
        spec.get("head_r", 0.115) * 1.02 * head_scale[2],
    )
    head_y = neck_y + 0.035 + head_r[1] * 0.88

    leg_x = hip_r * 0.56
    for side in (-1, 1):
        x = side * leg_x
        # boot / foot pointing forward
        b.ellipsoid(boot_mat, (x, y0 + 0.042, 0.038), (boot_r * 1.02, 0.048, boot_r * 1.75), seg=14, rings=8)
        b.ellipsoid(boot_mat, (x, y0 + 0.040, -0.035), (boot_r * 0.94, 0.044, boot_r * 1.05), seg=12, rings=7)
        # shin and thigh
        knee = (x, y0 + leg_len * 0.52, 0.004)
        hip = (side * leg_x * 0.90, hip_y - 0.02, 0.0)
        b.cylinder_between(boot_mat, (x, y0 + 0.07, -0.002), (x, knee[1] - 0.035, 0.0), boot_r * 0.92, boot_r * 1.02, seg=12)
        b.ellipsoid(boot_mat if spec.get("knee_boots", False) else leg_mat, knee, (boot_r * 1.02, boot_r * 0.95, boot_r * 1.0), seg=12, rings=7)
        b.cylinder_between(leg_mat, (x, knee[1] + 0.02, 0.0), hip, boot_r * 1.02, hip_r * 0.58, seg=12)
        # boot cuff
        if spec.get("boot_cuff", True):
            b.torus(boot_mat if not spec.get("cuff_mat") else spec["cuff_mat"], (x, y0 + leg_len * 0.42, 0.002), boot_r * 0.98, 0.012, major_seg=12, minor_seg=6)

    # short pelvis shell under the torso
    b.ellipsoid(torso_mat if spec.get("tunic_hips", False) else leg_mat, (0, hip_y - 0.005, 0), (hip_r * 0.98, 0.085 * s, hip_r * depth * 0.95), seg=16, rings=8)
    torso_lathe(b, torso_mat, hip_y, torso_h, spec)

    # belt + buckle
    waist_y = hip_y + torso_h * 0.30
    b.torus(belt_mat, (0, waist_y, 0), spec.get("waist_r", 0.12) * s * 0.98, 0.024, major_seg=20, minor_seg=7, scale_xz=(1.0, depth * 0.98))
    if buckle_mat:
        b.box(buckle_mat, (0, waist_y, spec.get("waist_r", 0.12) * s * depth * 0.93 + 0.018), (0.072, 0.062, 0.026))
        b.ellipsoid(spec.get("buckle_gem", buckle_mat), (0, waist_y, spec.get("waist_r", 0.12) * s * depth * 0.99 + 0.024), (0.022, 0.026, 0.014), seg=10, rings=6)

    # neck
    b.cylinder_between(boot_mat if spec.get("neck_mat") is None else spec["neck_mat"], (0, neck_y - 0.01, 0.0), (0, head_y - head_r[1] * 0.55, 0.012), 0.065 * s, 0.058 * s, seg=12)

    return {
        "y0": y0,
        "hip_y": hip_y,
        "waist_y": waist_y,
        "shoulder_y": shoulder_y,
        "neck_y": neck_y,
        "head_y": head_y,
        "head_r": head_r,
        "shoulder_x": shoulder_w * 0.5,
        "hip_r": hip_r,
        "s": s,
        "depth": depth,
    }


def add_face(
    b: MiniBuilder,
    head_y: float,
    head_r: tuple[float, float, float],
    *,
    skin: str = "skin",
    eye: str = "eye",
    eye_glow: str | None = None,
    nose: bool = True,
    mouth: bool = True,
    brow_mat: str | None = None,
    z_shift: float = 0.0,
) -> None:
    hx, hy, hz = head_r
    zf = hz + z_shift
    for side in (-1, 1):
        b.ellipsoid(eye, (side * hx * 0.38, head_y + hy * 0.10, zf * 0.93), (hx * 0.16, hy * 0.13, 0.020), seg=10, rings=6)
        if eye_glow:
            b.ellipsoid(eye_glow, (side * hx * 0.38, head_y + hy * 0.10, zf * 1.01), (hx * 0.075, hy * 0.075, 0.012), seg=8, rings=5)
        if brow_mat:
            b.box(
                brow_mat,
                (side * hx * 0.38, head_y + hy * 0.30, zf * 0.93),
                (hx * 0.42, hy * 0.075, 0.028),
                rot=(0, 0, side * -12),
            )
    if nose:
        b.ellipsoid(skin, (0, head_y - hy * 0.05, zf * 1.01), (hx * 0.16, hy * 0.20, hz * 0.24), seg=10, rings=6)
    if mouth:
        b.box("mouth", (0, head_y - hy * 0.48, zf * 0.92), (hx * 0.44, hy * 0.065, 0.024), rot=(0, 0, 0))


def add_human_head(
    b: MiniBuilder,
    spec: dict,
    *,
    skin: str = "skin",
    hair: str | None = "hair",
    hair_style: str = "long",
    eye: str = "eye",
    eye_glow: str | None = None,
    brow_mat: str | None = "hair",
    ears: str = "round",
    ear_mat: str | None = None,
) -> None:
    """Human / elf / valkyrie head with selectable hair style and ears."""
    y = spec["head_y"]
    hx, hy, hz = spec["head_r"]
    # head + jaw taper
    b.ellipsoid(skin, (0, y, 0.015), (hx, hy, hz), seg=20, rings=12)
    b.ellipsoid(skin, (0, y - hy * 0.42, 0.045), (hx * 0.78, hy * 0.58, hz * 0.80), seg=16, rings=8)
    add_face(b, y, (hx, hy, hz), skin=skin, eye=eye, eye_glow=eye_glow, brow_mat=brow_mat, z_shift=0.015)

    # ears
    ear_col = ear_mat or skin
    for side in (-1, 1):
        if ears == "pointed":
            b.ellipsoid(ear_col, (side * (hx + 0.035), y + hy * 0.08, 0.0), (0.052, 0.030, 0.024), rot=(0, side * -18, side * 34), seg=10, rings=6)
        elif ears == "round":
            b.ellipsoid(ear_col, (side * (hx + 0.010), y + hy * 0.02, 0.012), (0.024, 0.042, 0.024), seg=10, rings=6)

    if hair:
        if hair_style in ("long", "braids", "half_up", "flowing"):
            # back hair mass
            b.ellipsoid(hair, (0, y + hy * 0.08, -0.035), (hx * 1.07, hy * 1.04, hz * 0.96), seg=18, rings=10)
            # top cap swept over forehead
            b.ellipsoid(hair, (0, y + hy * 0.58, 0.012), (hx * 1.03, hy * 0.56, hz * 0.95), seg=18, rings=8)
            # side locks and back fall
            if hair_style == "long":
                b.ellipsoid(hair, (0, y - hy * 0.42, -hz * 0.90), (hx * 1.02, hy * 1.40, hz * 0.46), seg=16, rings=10)
                for side in (-1, 1):
                    b.ellipsoid(hair, (side * hx * 0.86, y - hy * 0.30, -0.015), (hx * 0.33, hy * 1.16, hz * 0.40), seg=12, rings=8)
            elif hair_style == "flowing":
                b.ellipsoid(hair, (0, y - hy * 0.60, -hz * 1.02), (hx * 1.12, hy * 1.62, hz * 0.52), seg=16, rings=10, rot=(10, 0, 0))
                for side in (-1, 1):
                    b.ellipsoid(hair, (side * hx * 0.88, y - hy * 0.28, -0.01), (hx * 0.32, hy * 1.02, hz * 0.38), seg=12, rings=8)
            elif hair_style == "braids":
                for side in (-1, 1):
                    b.ellipsoid(hair, (side * hx * 0.84, y - hy * 0.35, 0.0), (hx * 0.32, hy * 1.0, hz * 0.38), seg=12, rings=8)
                    for k in range(3):
                        b.ellipsoid(hair, (side * (hx * 0.90), y - hy * (0.95 + k * 0.34), hz * 0.18), (hx * 0.27 - k * 0.012, hy * 0.30, hz * 0.27 - k * 0.012), seg=10, rings=6)
            else:
                b.ellipsoid(hair, (0, y - hy * 0.20, -hz * 0.78), (hx * 0.95, hy * 0.95, hz * 0.48), seg=14, rings=8)
            # fringe sweep
            b.ellipsoid(hair, (-hx * 0.24, y + hy * 0.50, hz * 0.78), (hx * 0.62, hy * 0.34, hz * 0.30), rot=(0, 0, -18), seg=12, rings=6)
        elif hair_style == "bun":
            b.ellipsoid(hair, (0, y + hy * 0.16, -0.02), (hx * 1.05, hy * 0.92, hz * 0.96), seg=16, rings=10)
            b.ellipsoid(hair, (0, y + hy * 0.45, 0.0), (hx * 1.04, hy * 0.55, hz * 0.96), seg=16, rings=8)
            b.ellipsoid(hair, (0, y + hy * 1.18, -hz * 0.42), (hx * 0.62, hy * 0.56, hz * 0.60), seg=14, rings=8)
        elif hair_style == "short":
            b.ellipsoid(hair, (0, y + hy * 0.26, -0.012), (hx * 1.05, hy * 0.96, hz * 0.98), seg=16, rings=10)
            b.ellipsoid(hair, (0, y + hy * 0.52, hz * 0.55), (hx * 0.82, hy * 0.36, hz * 0.34), seg=12, rings=6)


def leaf(
    b: MiniBuilder,
    material: str,
    center: Sequence[float],
    size: Sequence[float],
    rot: Sequence[float] = (0, 0, 0),
) -> None:
    """A stylised leaf / feather: flattened ellipsoid with a raised rib."""
    b.ellipsoid(material, center, size, rot=rot, seg=12, rings=6)
    b.ellipsoid(material, center, (size[0] * 0.22, size[1] * 1.02, size[2] * 1.18), rot=rot, seg=8, rings=5)


def crown(
    b: MiniBuilder,
    metal: str,
    gem: str,
    *,
    y: float,
    x_scale: float = 1.0,
    z_scale: float = 1.0,
    band_radius: float = 0.115,
    spikes: int = 8,
    tall: float = 0.095,
    wing_style: bool = False,
    crystal_style: bool = False,
    ember_style: bool = False,
    antler_style: bool = False,
) -> None:
    """Royal headgear variants while keeping a shared crown silhouette."""
    b.torus(metal, (0, y, 0.012), band_radius, 0.019, scale_xz=(x_scale, z_scale), major_seg=24, minor_seg=8)
    b.torus(metal, (0, y + 0.030, 0.012), band_radius * 0.96, 0.011, scale_xz=(x_scale, z_scale), major_seg=24, minor_seg=6)
    for k in range(spikes):
        a = 2 * math.pi * k / spikes - math.pi / 2
        cx = math.cos(a) * band_radius * x_scale
        cz = math.sin(a) * band_radius * z_scale + 0.012
        front = max(0.0, math.sin(a))
        h = tall * (0.68 + 0.45 * front)
        if wing_style and k % 2 == 0:
            h *= 1.25
        if crystal_style and k % 2 == 0:
            h *= 1.30
        # spike: tapered 4-sided pyramid built from cylinder-ish lathe
        b.lathe(
            metal,
            [(0.030, 0.0), (0.022, h * 0.45), (0.002, h)],
            center=(cx, y + 0.02, cz),
            seg=8,
            scale_xz=(1.0, 1.0),
            cap_bottom=True,
        )
        if k % 2 == 0:
            b.ellipsoid(gem, (cx, y + 0.000, cz + (0.022 if front > 0.3 else 0.0)), (0.022, 0.026, 0.020), seg=10, rings=6)
    # front centre jewel
    b.ellipsoid(gem, (0, y + 0.012, 0.012 + band_radius * z_scale + 0.020), (0.034, 0.040, 0.024), seg=12, rings=8)
    b.torus(metal, (0, y + 0.012, 0.012 + band_radius * z_scale + 0.012), 0.038, 0.008, rot=(90, 0, 0), major_seg=16, minor_seg=6)
    if wing_style:
        for side in (-1, 1):
            for f in range(3):
                leaf(
                    b,
                    metal,
                    (side * (band_radius * x_scale + 0.035 + f * 0.024), y + 0.04 + f * 0.022, 0.005),
                    (0.060 + f * 0.008, 0.026, 0.012),
                    rot=(0, 0, side * (-22 + f * 22)),
                )
    if crystal_style:
        for side in (-1, 1):
            b.ellipsoid(gem, (side * (band_radius * x_scale + 0.032), y + 0.095, 0.012), (0.026, 0.064, 0.024), rot=(0, 0, side * -18), seg=6, rings=5)
        b.ellipsoid(gem, (0, y + 0.155, 0.012), (0.032, 0.085, 0.030), seg=6, rings=5)
    if antler_style:
        for side in (-1, 1):
            base = (side * 0.065, y + 0.035, 0.005)
            b.cylinder_between(metal, base, (side * 0.14, y + 0.13, -0.005), 0.018, 0.012, seg=8)
            b.cylinder_between(metal, (side * 0.11, y + 0.085, -0.002), (side * 0.19, y + 0.105, 0.012), 0.012, 0.006, seg=8)
            b.cylinder_between(metal, (side * 0.14, y + 0.13, -0.005), (side * 0.16, y + 0.21, -0.012), 0.012, 0.005, seg=8)
            b.cylinder_between(metal, (side * 0.14, y + 0.13, -0.005), (side * 0.21, y + 0.17, -0.005), 0.010, 0.005, seg=8)
    if ember_style:
        for side in (-1, 1):
            b.box(metal, (side * (band_radius * x_scale * 0.86), y + 0.055, 0.018), (0.050, 0.10, 0.050), rot=(0, 0, side * -14))
        b.ellipsoid(gem, (0, y + 0.06, 0.012 + band_radius * z_scale + 0.022), (0.030, 0.040, 0.022), seg=8, rings=6)


def sword(
    b: MiniBuilder,
    *,
    grip: Sequence[float],
    tip: Sequence[float],
    blade_mat: str,
    guard_mat: str,
    grip_mat: str,
    pommel_mat: str,
    blade_w: float = 0.075,
    blade_t: float = 0.026,
    guard_w: float = 0.20,
    style: str = "straight",
    glow_mat: str | None = None,
) -> None:
    """Real 3D sword: grip, crossguard, pommel and pointed extruded blade."""
    gx, gy, gz = grip
    tx, ty, tz = tip
    # decompose direction to orient hilt/blade in the YZ/XZ plane using aligned frame
    with b.aligned(grip, tip):
        # frame origin = grip, local +Y runs to the tip; length = distance
        axis_len = math.dist(grip, tip)
        # grip runs from local y=-0.10..0.0
        b.cylinder_between(grip_mat, (0, -0.105, 0), (0, 0.0, 0), 0.028, 0.031, seg=10)
        b.ellipsoid(pommel_mat, (0, -0.118, 0), (0.042, 0.042, 0.042), seg=12, rings=8)
        b.box(guard_mat, (0, 0.018, 0), (guard_w, 0.046, 0.050))
        for side in (-1, 1):
            b.ellipsoid(guard_mat, (side * guard_w * 0.5, 0.020, 0), (0.036, 0.034, 0.038), seg=10, rings=6)
        # blade in local XY plane (thin in Z)
        length = max(0.12, axis_len - 0.04)
        if style == "leaf":
            pts = [
                (-blade_w * 0.44, 0.04),
                (-blade_w * 0.74, length * 0.36),
                (-blade_w * 0.56, length * 0.68),
                (0.0, length),
                (blade_w * 0.56, length * 0.68),
                (blade_w * 0.74, length * 0.36),
                (blade_w * 0.44, 0.04),
            ]
            b.extrude(blade_mat, pts, -blade_t * 0.5, blade_t * 0.5)
            b.box(blade_mat, (0, 0.04 + length * 0.42, 0), (0.018, length * 0.78, blade_t * 1.25))
            if glow_mat:
                b.ellipsoid(glow_mat, (0, 0.04 + length * 0.42, 0), (0.020, length * 0.34, blade_t * 0.92), seg=8, rings=5)
        elif style == "flame":
            pts = [
                (-blade_w * 0.42, 0.04),
                (-blade_w * 0.66, length * 0.30),
                (-blade_w * 0.40, length * 0.54),
                (-blade_w * 0.52, length * 0.78),
                (0.0, length * 1.00),
                (blade_w * 0.52, length * 0.78),
                (blade_w * 0.40, length * 0.54),
                (blade_w * 0.66, length * 0.30),
                (blade_w * 0.42, 0.04),
            ]
            b.extrude(blade_mat, pts, -blade_t * 0.5, blade_t * 0.5)
            b.box(glow_mat or blade_mat, (0, 0.04 + length * 0.42, 0), (0.020, length * 0.76, blade_t * 1.22))
            if glow_mat:
                # blue flame licks rising along the edges
                for off, yy in ((-0.052, 0.58), (0.052, 0.70), (0.0, 0.84)):
                    b.ellipsoid(glow_mat, (off, 0.04 + length * yy, 0), (0.024, length * 0.14, 0.016), seg=8, rings=5)
        elif style == "crystal":
            pts = [
                (-blade_w * 0.30, 0.04),
                (-blade_w * 0.64, length * 0.34),
                (-blade_w * 0.36, length * 0.72),
                (0.0, length),
                (blade_w * 0.36, length * 0.72),
                (blade_w * 0.64, length * 0.34),
                (blade_w * 0.30, 0.04),
            ]
            b.extrude(blade_mat, pts, -blade_t * 0.62, blade_t * 0.62)
            b.extrude(glow_mat or blade_mat, [(-0.016, 0.10), (0.0, 0.06), (0.016, 0.10), (0.0, length * 0.84)], -blade_t * 0.75, blade_t * 0.75)
        elif style == "broad":
            pts = [
                (-blade_w * 0.50, 0.04),
                (-blade_w * 0.64, length * 0.76),
                (0.0, length),
                (blade_w * 0.64, length * 0.76),
                (blade_w * 0.50, 0.04),
            ]
            b.extrude(blade_mat, pts, -blade_t * 0.5, blade_t * 0.5)
            b.box(glow_mat or blade_mat, (0, 0.04 + length * 0.4, 0), (0.022, length * 0.72, blade_t * 1.22))
        else:  # straight
            pts = [
                (-blade_w * 0.44, 0.04),
                (-blade_w * 0.46, length * 0.84),
                (0.0, length),
                (blade_w * 0.46, length * 0.84),
                (blade_w * 0.44, 0.04),
            ]
            b.extrude(blade_mat, pts, -blade_t * 0.5, blade_t * 0.5)
            b.box(glow_mat or blade_mat, (0, 0.04 + length * 0.42, 0), (0.018, length * 0.78, blade_t * 1.18))


def shield(
    b: MiniBuilder,
    *,
    center: Sequence[float],
    radius: float,
    face_mat: str,
    rim_mat: str,
    boss_mat: str,
    accent_mat: str | None = None,
    shape: str = "round",
    rot: Sequence[float] = (0, 0, 0),
) -> None:
    """Shield held in front/side with raised rim, boss and house emblem."""
    with b.placed(pos=center, rot=rot):
        # local face normal +Z; depth along Z
        if shape == "tower":
            pts = [(-radius * 0.78, radius), (radius * 0.78, radius), (radius * 0.84, -radius * 0.35), (0, -radius * 1.08), (-radius * 0.84, -radius * 0.35)]
            b.extrude(face_mat, pts, -0.036, 0.038)
            # raised border as scaled backing plate
            b.extrude(rim_mat, [(x * 1.10, y * 1.08 - 0.008) for x, y in pts], -0.050, 0.020)
            b.box(rim_mat, (0, radius * 0.06, 0.052), (0.060, radius * 1.72, 0.026))
            b.box(rim_mat, (0, radius * 0.66, 0.052), (radius * 1.48, 0.060, 0.026))
        elif shape == "leaf":
            pts = [(0, radius * 1.12), (radius * 0.82, radius * 0.28), (radius * 0.62, -radius * 0.62), (0, -radius * 1.05), (-radius * 0.62, -radius * 0.62), (-radius * 0.82, radius * 0.28)]
            b.extrude(face_mat, pts, -0.034, 0.036)
            b.extrude(rim_mat, [(x * 1.08, y * 1.06) for x, y in pts], -0.048, 0.020)
            b.box(rim_mat, (0, -0.02, 0.050), (0.050, radius * 1.66, 0.022))
            for side in (-1, 1):
                for k in range(3):
                    b.ellipsoid(rim_mat, (side * radius * (0.26 + k * 0.08), radius * (0.42 - k * 0.32), 0.052), (radius * 0.24, radius * 0.085, 0.022), rot=(0, 0, side * 26), seg=10, rings=5)
        else:  # round
            b.cylinder_between(face_mat, (0, 0, -0.026), (0, 0, 0.028), radius * 0.95, radius * 0.90, seg=24, cap_start=True, cap_end=True)
            b.torus(rim_mat, (0, 0, 0.010), radius * 0.96, 0.034, rot=(0, 0, 0), major_seg=24, minor_seg=8)
            b.disc(face_mat, (0, 0, 0.034), radius * 0.90, rot=(90, 0, 0), seg=24)
            b.torus(accent_mat or rim_mat, (0, 0, 0.050), radius * 0.66, 0.022, rot=(0, 0, 0), major_seg=20, minor_seg=6)
        # central boss
        b.ellipsoid(boss_mat, (0, 0.02, 0.072), (radius * 0.30, radius * 0.30, 0.070), seg=14, rings=8)
        b.ellipsoid(accent_mat or boss_mat, (0, 0.02, 0.112), (radius * 0.14, radius * 0.14, 0.046), seg=10, rings=6)


def tome(
    b: MiniBuilder,
    *,
    center: Sequence[float],
    cover_mat: str,
    page_mat: str,
    metal_mat: str,
    gem_mat: str | None = None,
    rot: Sequence[float] = (0, 0, 0),
    width: float = 0.24,
    height: float = 0.30,
    thick: float = 0.075,
    open_cover: bool = False,
    clasp: bool = True,
) -> None:
    """Ancient tome standing upright in front of the character (cover +Z)."""
    with b.placed(pos=center, rot=rot):
        # back cover
        b.box(cover_mat, (0, 0, -thick * 0.5), (width, height, 0.030))
        # page block slightly inset
        b.box(page_mat, (width * 0.025, 0, 0), (width * 0.86, height * 0.90, thick * 0.72))
        # individual page layers for visible thickness
        for i in range(3):
            b.box(page_mat, (width * 0.03, 0, -thick * 0.24 + i * thick * 0.24), (width * 0.84, height * 0.91, 0.012))
        # front cover raised around page block as frame pieces
        b.box(cover_mat, (-width * 0.42, 0, thick * 0.5), (0.040, height, 0.036))
        b.box(cover_mat, (0, height * 0.47, thick * 0.5), (width, 0.044, 0.036))
        b.box(cover_mat, (0, -height * 0.47, thick * 0.5), (width, 0.044, 0.036))
        # rounded spine on the right side, with raised bands
        b.cylinder_between(cover_mat, (width * 0.5, -height * 0.5, -thick * 0.4), (width * 0.5, height * 0.5, -thick * 0.4), 0.038, 0.038, seg=10)
        for yy in (-0.34, -0.12, 0.12, 0.34):
            b.torus(metal_mat, (width * 0.5, height * yy, -thick * 0.4), 0.040, 0.010, rot=(0, 0, 0), major_seg=12, minor_seg=6)
        # metal corner protectors
        for sx in (-1, 1):
            for sy in (-1, 1):
                b.box(metal_mat, (sx * (width * 0.48), sy * (height * 0.46), 0.022), (0.060, 0.060, 0.040))
        # central emblem plate and gem
        b.extrude(metal_mat, [(0, 0.085), (0.055, 0), (0, -0.085), (-0.055, 0)], 0.055, 0.078)
        b.ellipsoid(gem_mat or metal_mat, (0, 0, 0.092), (0.036, 0.036, 0.025), seg=12, rings=8)
        if clasp:
            for yy in (-height * 0.30, height * 0.30):
                b.box(metal_mat, (width * 0.43, yy, 0.004), (0.095, 0.040, thick * 1.02))
        if open_cover:
            # back cover fanned open behind the page block
            with b.placed(pos=(-width * 0.50, 0, -thick * 0.4), rot=(0, -28, 0)):
                b.box(cover_mat, (-width * 0.36, 0, 0), (width * 0.72, height * 0.98, 0.032))


def quill(
    b: MiniBuilder,
    feather_mat: str,
    shaft_mat: str,
    *,
    grip: Sequence[float],
    tip: Sequence[float],
    size: float = 1.0,
) -> None:
    """Feather quill from grip (nib end) toward tip (feather end)."""
    gx, gy, gz = grip
    tx, ty, tz = tip
    b.cylinder_between(shaft_mat, grip, tip, 0.010, 0.006, seg=8)
    dx, dy, dz = tx - gx, ty - gy, tz - gz
    length = math.sqrt(dx * dx + dy * dy + dz * dz) or 1.0
    ux, uy, uz = dx / length, dy / length, dz / length
    # feather vane as flattened ellipsoid around the upper shaft, angled like a plume
    cx, cy, cz = gx + dx * 0.72, gy + dy * 0.72, gz + dz * 0.72
    b.ellipsoid(feather_mat, (cx, cy, cz), (0.060 * size, length * 0.34, 0.020), rot=(-12, 0, -32), seg=12, rings=6)
    b.ellipsoid(feather_mat, (cx + 0.028, cy - 0.045, cz), (0.042 * size, length * 0.24, 0.018), rot=(-12, 0, -48), seg=10, rings=6)


def potion_bottle(
    b: MiniBuilder,
    liquid_mat: str,
    glow_mat: str,
    glass_mat: str,
    cork_mat: str,
    metal_mat: str,
    *,
    center: Sequence[float],
    scale: float = 1.0,
    rot: Sequence[float] = (0, 0, 0),
    style: str = "round",
) -> None:
    """Glowing healing potion with real glass shell, liquid core, neck, cork and band."""
    with b.placed(pos=center, rot=rot, scale=(scale, scale, scale)):
        if style == "flask":
            # wide potion flask with bulb and long neck
            b.lathe(liquid_mat, [(0.0, -0.132), (0.060, -0.120), (0.084, -0.060), (0.072, -0.005), (0.038, 0.030)], center=(0, 0, 0), seg=16)
            b.lathe(glass_mat, [(0.072, -0.066), (0.092, -0.058), (0.086, -0.006), (0.045, 0.038), (0.032, 0.095)], center=(0, 0, 0), seg=16, smooth=True)
        elif style == "crystal":
            pts = [(0.0, -0.140), (0.056, -0.073), (0.070, -0.015), (0.044, 0.035), (0.0, 0.052)]
            b.lathe(liquid_mat, [(max(0.0, r * 0.72), y) for r, y in pts], center=(0, 0, 0), seg=8, smooth=False, scale_xz=(1.0, 0.72))
            b.lathe(glass_mat, [(0.060, -0.070), (0.078, 0.010), (0.050, 0.078), (0.030, 0.140)], center=(0, 0, 0), seg=8, smooth=False)
        elif style == "vial":
            b.cylinder_between(liquid_mat, (0, -0.115, 0), (0, 0.060, 0), 0.036, 0.036, seg=14, cap_start=True, cap_end=True)
            b.cylinder_between(glass_mat, (0, -0.130, 0), (0, 0.115, 0), 0.046, 0.036, seg=14, cap_start=True, cap_end=False)
        else:  # round
            b.ellipsoid(liquid_mat, (0, -0.055, 0), (0.084, 0.082, 0.084), seg=16, rings=10)
            b.ellipsoid(glow_mat, (0, -0.050, 0), (0.044, 0.048, 0.042), seg=12, rings=7)
            b.cylinder_between(glass_mat, (0, 0.005, 0), (0, 0.088, 0), 0.040, 0.031, seg=12, cap_start=False, cap_end=False)
            b.torus(glass_mat, (0, 0.072, 0), 0.035, 0.010, major_seg=14, minor_seg=6)
        # neck collar, cork and decorative band
        if style != "vial":
            b.torus(metal_mat, (0, 0.100, 0), 0.033, 0.012, major_seg=14, minor_seg=6)
        else:
            b.torus(metal_mat, (0, 0.082, 0), 0.038, 0.012, major_seg=14, minor_seg=6)
        b.lathe(cork_mat, [(0.028, 0.100), (0.036, 0.145), (0.030, 0.162)], center=(0, 0, 0), seg=12, cap_top=True)
        # tiny shoulder straps / rune band
        b.torus(metal_mat, (0, -0.090 if style != "vial" else -0.060, 0), 0.052 if style == "round" else 0.040, 0.009, major_seg=14, minor_seg=5)
        # sparkle glow bubbles
        b.ellipsoid(glow_mat, (0.020, -0.020, 0.060), (0.016, 0.018, 0.014), seg=8, rings=5)
        b.ellipsoid(glow_mat, (-0.030, -0.070, 0.050), (0.011, 0.013, 0.010), seg=8, rings=5)


def satchel(
    b: MiniBuilder,
    leather: str,
    light_leather: str,
    metal: str,
    *,
    center: Sequence[float],
    rot: Sequence[float] = (0, 0, 0),
    scale: float = 1.0,
    vial_liquid: str | None = None,
    vial_glow: str | None = None,
    glass: str = "glass",
) -> None:
    """Medicine satchel with flap, buckle, pockets and optional side vials."""
    with b.placed(pos=center, rot=rot, scale=(scale, scale, scale)):
        b.box(leather, (0, 0, 0), (0.19, 0.17, 0.095))
        b.box(light_leather, (0, 0.045, 0.046), (0.20, 0.085, 0.040))
        b.ellipsoid(light_leather, (0, -0.02, 0.042), (0.097, 0.068, 0.040), seg=14, rings=7)
        b.box(metal, (0, -0.035, 0.078), (0.046, 0.060, 0.030))
        b.ellipsoid(metal, (0, -0.035, 0.094), (0.018, 0.020, 0.014), seg=8, rings=5)
        # front pockets and vertical straps
        for sx in (-0.060, 0.060):
            b.box(light_leather, (sx, -0.070, 0.052), (0.050, 0.060, 0.036))
            b.cylinder_between(leather, (sx, 0.080, 0.052), (sx, -0.080, 0.052), 0.015, 0.015, seg=8)
            b.box(metal, (sx, -0.030, 0.074), (0.030, 0.030, 0.018))
        # strap looping up across the body (visible over the hip)
        b.cylinder_between(leather, (-0.090, 0.130, 0.030), (-0.110, 0.260, 0.000), 0.022, 0.022, seg=8)
        if vial_liquid and vial_glow:
            for sx, h in ((-0.125, 0.105), (0.125, 0.085)):
                potion_bottle(b, vial_liquid, vial_glow, glass, "cork", metal, center=(sx, 0.010, 0.020), scale=0.46 if h < 0.1 else 0.52, style="vial")
