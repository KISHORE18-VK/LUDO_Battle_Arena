"""Arcanum and Ironclad miniature sculpts."""

from __future__ import annotations

import math

from forge_lib import MiniBuilder
from common import add_materials, mark_trim
from parts import (
    add_human_head,
    arm,
    crown,
    humanoid_frame,
    leaf,
    pedestal,
    potion_bottle,
    quill,
    satchel,
    shield,
    sword,
    tome,
)

ROLES = ("fighter", "wise", "ruler", "healer")


# ============================================================================
# ARCANUM — amethyst / silver High Elves (female, theme-default pending)
# ============================================================================

ARCANUM_MATS = [
    ("accent", "#8e44ad", 0.18, 0.42),
    ("accent_dark", "#5a2680", 0.15, 0.48),
    ("accent_light", "#c58bea", 0.20, 0.38),
    ("crystal", "#b06cff", 0.35, 0.14, "#8e4dff", 0.8),
    ("crystal_light", "#e3c8ff", 0.30, 0.10, "#c9a1ff", 0.55),
    ("metal", "#cfd6e6", 0.92, 0.24),
    ("metal_dark", "#6f7892", 0.84, 0.34),
    ("silver_edge", "#f1f4ff", 0.90, 0.16, "#cfdcff", 0.32),
    ("gold", "#e7c15b", 0.86, 0.26),
    ("gold_bright", "#ffe89e", 0.55, 0.22),
    ("skin", "#f1d4c6", 0.0, 0.58),
    ("hair", "#efe7ff", 0.04, 0.48),
    ("hair_dark", "#c3b3e8", 0.04, 0.52),
    ("eye", "#291b40", 0.0, 0.25),
    ("eye_glow", "#d9b4ff", 0.1, 0.18, "#bf8cff", 1.6),
    ("mouth", "#a85d78", 0.0, 0.55),
    ("cloth", "#f0ebfb", 0.0, 0.84),
    ("cloth_shade", "#c1b5dc", 0.0, 0.86),
    ("cloak", "#4d2178", 0.05, 0.72),
    ("cloak_dark", "#2f1452", 0.05, 0.76),
    ("leather", "#4a3a5c", 0.0, 0.68),
    ("leather_light", "#7a6694", 0.0, 0.66),
    ("wood", "#4c334d", 0.0, 0.74),
    ("parchment", "#f6eed8", 0.0, 0.82),
    ("gem", "#c07bff", 0.30, 0.15, "#a45cff", 1.2),
    ("glow", "#e6c6ff", 0.1, 0.18, "#c99aff", 1.9),
    ("glass", "#ece2ff", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
]

ARCANUM_SPEC = dict(
    bulk=0.93, depth=0.72, leg_len=0.385, torso_h=0.305, shoulder_w=0.30,
    hip_r=0.122, waist_r=0.095, chest_r=0.136, shoulder_r=0.112, neck_r=0.052,
    boot_r=0.052, head_r=0.106, neck_mat="skin",
)


def _arcanum_frame(b: MiniBuilder, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "accent_dark", "metal", radius=0.265)
    a = humanoid_frame(
        b, ARCANUM_SPEC, torso_mat=torso_mat, leg_mat=leg_mat, boot_mat=boot_mat,
        belt_mat="leather", buckle_mat="gold",
    )
    a["sx"] = ARCANUM_SPEC["shoulder_w"] * 0.5
    return a


def _arcanum_head(
    b: MiniBuilder,
    y: float,
    hr: tuple[float, float, float],
    *,
    style: str = "long",
    circlet: str | None = "metal",
    glow_eyes: bool = True,
) -> None:
    spec = {"head_y": y, "head_r": hr}
    add_human_head(
        b, spec, skin="skin", hair="hair", hair_style=style,
        eye="eye", eye_glow="eye_glow" if glow_eyes else None,
        brow_mat="hair_dark", ears="pointed", ear_mat="skin",
    )
    hx, hy, hz = hr
    # elven ear tips with silver ear cuffs
    for side in (-1, 1):
        b.ellipsoid("skin", (side * (hx + 0.072), y + hy * 0.26, -0.010), (0.046, 0.022, 0.020), rot=(0, side * -16, side * 42), seg=10, rings=6)
        b.torus("metal", (side * (hx + 0.052), y + hy * 0.17, -0.002), 0.026, 0.007, rot=(0, side * 30, side * -20), major_seg=12, minor_seg=5)
    # long side-swept fringe framing the face
    b.ellipsoid("hair", (-hx * 0.34, y + hy * 0.44, hz * 0.80), (hx * 0.60, hy * 0.33, hz * 0.28), rot=(0, 0, -24), seg=12, rings=6)
    b.ellipsoid("hair", (hx * 0.42, y + hy * 0.36, hz * 0.72), (hx * 0.44, hy * 0.42, hz * 0.24), rot=(0, 0, 20), seg=12, rings=6)
    for side in (-1, 1):
        b.ellipsoid("hair", (side * hx * 0.94, y - hy * 0.36, -hz * 0.15), (hx * 0.26, hy * 1.10, hz * 0.32), seg=12, rings=8)
    # starlight sigil on forehead
    b.ellipsoid("glow", (0, y + hy * 0.40, hz * 0.92), (0.014, 0.024, 0.012), rot=(0, 0, 45), seg=8, rings=5)
    if circlet:
        b.torus(circlet, (0, y + hy * 0.50, 0.012), hx * 0.97, 0.012, major_seg=20, minor_seg=6)
        b.ellipsoid("gem", (0, y + hy * 0.51, hz * 0.99), (0.024, 0.032, 0.018), seg=10, rings=6)
        b.torus("metal" if circlet == "gold" else "gold", (0, y + hy * 0.51, hz * 0.95), 0.028, 0.007, rot=(90, 0, 0), major_seg=12, minor_seg=5)
        for side in (-1, 1):
            b.ellipsoid("crystal_light", (side * (hx + 0.010), y + hy * 0.64, 0.010), (0.016, 0.055, 0.016), rot=(0, 0, side * -24), seg=6, rings=5)


def _arcanum_stars(b: MiniBuilder, cx: float, cy: float, cz: float, spread: float = 0.16, count: int = 7) -> None:
    """Small four-point arcane stars hovering in front of a surface."""
    for k in range(count):
        ang = 2 * math.pi * k / count + 0.35
        rad = spread * (0.55 if k % 2 == 0 else 1.0)
        ox, oy = math.cos(ang) * rad, math.sin(ang) * rad * 1.15
        size = 0.024 if k % 2 == 0 else 0.017
        b.ellipsoid("glow", (cx + ox, cy + oy, cz), (size, size, 0.012), seg=8, rings=5)
        b.ellipsoid("glow", (cx + ox, cy + oy, cz), (size * 0.35, size * 1.7, 0.010), seg=8, rings=5)
        b.ellipsoid("glow", (cx + ox, cy + oy, cz), (size * 1.7, size * 0.35, 0.010), seg=8, rings=5)


def _arcanum_star(b: MiniBuilder, mat: str, center: tuple[float, float, float], radius: float, thick: float = 0.022, points: int = 5, rot: tuple[float, float, float] = (0, 0, 0)) -> None:
    pts = []
    for k in range(points * 2):
        ang = -math.pi / 2 + k * math.pi / points
        rad = radius if k % 2 == 0 else radius * 0.44
        pts.append((math.cos(ang) * rad, math.sin(ang) * rad))
    b.extrude(mat, pts, -thick * 0.5, thick * 0.5, center=center, rot=rot)


def _arcanum_shoulders(b: MiniBuilder, sx: float, sy: float, mat: str = "metal", trim: str = "silver_edge", spikes: bool = False) -> None:
    for side in (-1, 1):
        px = side * (sx + 0.012)
        b.ellipsoid(mat, (px, sy + 0.010, 0.0), (0.090, 0.072, 0.102), seg=16, rings=9)
        b.ellipsoid(trim, (px + side * 0.032, sy + 0.034, 0.006), (0.050, 0.044, 0.070), seg=12, rings=7)
        b.torus("gold", (px, sy - 0.022, 0), 0.074, 0.012, rot=(0, 0, 90), major_seg=16, minor_seg=6)
        if spikes:
            for k in range(2):
                _arcanum_star(b, "gold_bright", (px + side * (0.036 + k * 0.030), sy + 0.070 + k * 0.022, 0.020), 0.042 - k * 0.008, 0.024)
            b.ellipsoid("crystal", (px + side * 0.062, sy + 0.060, -0.010), (0.026, 0.070, 0.030), rot=(0, 0, side * -30), seg=6, rings=5)


def build_arcanum(b: MiniBuilder, role: str) -> None:
    add_materials(b, ARCANUM_MATS)
    s = ARCANUM_SPEC
    sx = s["shoulder_w"] * 0.5

    if role == "fighter":
        a = _arcanum_frame(b, "metal", "accent_dark", "metal_dark")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        _arcanum_shoulders(b, sx, sy, "metal", "silver_edge", spikes=True)
        # layered amethyst battle skirt with silver plates
        b.cape("accent", top_y=hip + 0.045, bottom_y=hip - 0.215, top_half=0.195, bottom_half=0.255, z_top=0.090, z_bottom=0.130, wrap=-0.02, cols=7, rows=5, notch=0.035)
        b.cape("accent", top_y=hip + 0.045, bottom_y=hip - 0.215, top_half=0.195, bottom_half=0.255, z_top=-0.090, z_bottom=-0.130, wrap=0.02, cols=7, rows=5, notch=0.035)
        for side in (-1, 1):
            b.extrude("metal", [(-0.055, 0.11), (0.055, 0.11), (0.068, -0.02), (0.0, -0.115), (-0.068, -0.02)], -0.016, 0.016, center=(side * 0.105, hip - 0.020, 0.108), rot=(8, 0, side * 4))
            _arcanum_star(b, "silver_edge", (side * 0.105, hip + 0.010, 0.130), 0.040, 0.014)
        # silver-trimmed breastplate with arcane crystal core
        b.ellipsoid("metal", (0, hip + 0.232, 0.105), (0.138, 0.110, 0.064), seg=18, rings=10)
        b.torus("silver_edge", (0, hip + 0.268, 0.118), 0.090, 0.012, rot=(76, 0, 0), major_seg=18, minor_seg=6)
        b.torus("gold", (0, hip + 0.215, 0.125), 0.074, 0.010, rot=(88, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("crystal", (0, hip + 0.235, 0.168), (0.032, 0.048, 0.022), seg=6, rings=5)
        b.ellipsoid("glow", (0, hip + 0.235, 0.178), (0.014, 0.028, 0.012), seg=8, rings=5)
        # short silver half-cape
        b.cape("cloak", top_y=sy + 0.010, bottom_y=y0 + 0.14, top_half=0.195, bottom_half=0.27, z_top=-0.092, z_bottom=-0.205, wrap=0.070, cols=8, rows=7, notch=0.04)
        b.cape("accent_dark", top_y=sy + 0.005, bottom_y=sy - 0.14, top_half=0.205, bottom_half=0.24, z_top=-0.098, z_bottom=-0.160, wrap=0.05, cols=7, rows=4)
        _arcanum_head(b, hy, hr, style="bun", circlet="metal")
        # high elven circlet crest
        for k in range(3):
            b.ellipsoid("crystal", (0, hy + hr[1] * (0.84 + k * 0.13), 0.030 - k * 0.010), (0.024 - k * 0.004, 0.062 - k * 0.008, 0.018), seg=6, rings=5)

        # right arm: amethyst crystal sword
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.085, sy - 0.115, 0.040)
        r_wr = (-sx - 0.098, sy - 0.008, 0.135)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent_dark", lower_mat="metal", hand_mat="skin", r_upper=0.052, r_elbow=0.046, r_wrist=0.039, joint_mat="metal_dark")
        b.ellipsoid("metal", (r_wr[0], r_wr[1] - 0.002, r_wr[2]), (0.058, 0.064, 0.064), seg=12, rings=7)
        sword(
            b, grip=(r_wr[0] - 0.010, r_wr[1] - 0.010, r_wr[2] + 0.012), tip=(r_wr[0] - 0.092, r_wr[1] + 0.565, r_wr[2] + 0.055),
            blade_mat="crystal", guard_mat="silver_edge", grip_mat="leather", pommel_mat="gem",
            blade_w=0.092, blade_t=0.030, guard_w=0.225, style="crystal", glow_mat="glow",
        )
        # left arm: star shield
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.088, sy - 0.108, 0.045)
        l_wr = (sx + 0.070, sy - 0.070, 0.175)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent_dark", lower_mat="metal", hand_mat="skin", r_upper=0.052, r_elbow=0.046, r_wrist=0.039, joint_mat="metal_dark")
        b.ellipsoid("metal", (l_sh[0] + 0.006, l_sh[1], 0.006), (0.058, 0.062, 0.066), seg=12, rings=7)
        shield(b, center=(sx + 0.088, sy - 0.094, 0.212), radius=0.188, face_mat="accent_dark", rim_mat="metal", boss_mat="gold", accent_mat="silver_edge", shape="round", rot=(0, -14, 0))
        # large arcane 8-point star across the shield face
        _arcanum_star(b, "crystal", (sx + 0.088, sy - 0.092, 0.342), 0.130, 0.022, points=4)
        _arcanum_star(b, "glow", (sx + 0.088, sy - 0.092, 0.358), 0.088, 0.018, points=4, rot=(0, 0, 45))
        b.ellipsoid("gem", (sx + 0.088, sy - 0.092, 0.372), (0.036, 0.036, 0.018), seg=12, rings=7)

    elif role == "wise":
        a = _arcanum_frame(b, "accent_dark", "cloth_shade", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        # long layered star-scribe gown
        b.lathe("accent_dark", [(0.305, y0 + 0.015), (0.280, y0 + 0.06), (0.226, y0 + 0.19), (0.172, hip - 0.02), (0.142, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "silver_edge", y0 + 0.075, 0.286, 0.016, 0.82)
        mark_trim(b, "accent", y0 + 0.120, 0.267, 0.022, 0.82)
        b.lathe("accent", [(0.280, y0 + 0.105), (0.236, y0 + 0.21), (0.192, y0 + 0.33), (0.164, hip + 0.0)], seg=22, scale_xz=(1.0, 0.825), cap_bottom=True, cap_top=True)
        # front star-stitched stole
        b.cape("cloth", top_y=hip + 0.15, bottom_y=hip - 0.225, top_half=0.090, bottom_half=0.118, z_top=0.150, z_bottom=0.192, wrap=-0.01, cols=6, rows=6, notch=0.025)
        for k in range(4):
            yy = hip - 0.16 + k * 0.078
            _arcanum_star(b, "gold_bright" if k % 2 == 0 else "crystal", (0, yy, 0.184 + (k - 1.5) * 0.003), 0.032, 0.014, points=4, rot=(0, 0, 22.5))
        # constellation-studded shoulder mantle
        b.ellipsoid("accent_dark", (0, sy - 0.020, -0.035), (0.242, 0.102, 0.140), seg=18, rings=9)
        b.torus("silver_edge", (0, sy - 0.055, 0.0), 0.222, 0.018, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        for side in (-1, 1):
            for k in range(3):
                _arcanum_star(b, "glow" if k == 0 else "crystal_light", (side * (0.11 + k * 0.042), sy + 0.035 - k * 0.018, 0.074 + k * 0.010), 0.030 - k * 0.005, 0.012, points=4)
        _arcanum_stars(b, 0, sy - 0.03, 0.128, 0.115, 5)
        # floating halo rings behind the head
        b.torus("glow", (0, hy + hr[1] * 0.15, -0.125), 0.165, 0.010, rot=(0, 0, 0), major_seg=24, minor_seg=6)
        b.torus("crystal", (0, hy + hr[1] * 0.15, -0.140), 0.195, 0.008, rot=(12, 20, 0), major_seg=24, minor_seg=5)
        for k in range(6):
            ang = 2 * math.pi * k / 6 + 0.3
            _arcanum_star(b, "glow", (math.cos(ang) * 0.165, hy + hr[1] * 0.15 + math.sin(ang) * 0.165, -0.112), 0.024, 0.010, points=4)
        _arcanum_head(b, hy, hr, style="long", circlet="metal")
        # crescent-moon hair jewel + long earring chains
        b.ellipsoid("gold_bright", (hr[0] * 0.72, hy + hr[1] * 0.72, hr[2] * 0.45), (0.030, 0.044, 0.018), rot=(0, 0, 24), seg=10, rings=6)
        for side in (-1, 1):
            for k in range(2):
                b.ellipsoid("crystal_light", (side * (hr[0] + 0.048), hy - hr[1] * (0.18 + k * 0.22), 0.010), (0.014, 0.030, 0.014), seg=8, rings=5)

        # right arm holds a star quill
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.086, sy - 0.120, 0.050)
        r_wr = (-sx - 0.095, sy - 0.030, 0.170)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent", lower_mat="accent", hand_mat="skin", r_upper=0.053, r_elbow=0.049, r_wrist=0.039, joint_mat="accent_dark")
        b.ellipsoid("accent_dark", (r_sh[0] - 0.006, r_sh[1] + 0.002, 0.0), (0.068, 0.064, 0.076), seg=12, rings=7)
        b.torus("silver_edge", (r_wr[0], r_wr[1], r_wr[2]), 0.042, 0.011, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        quill(b, "hair", "metal", grip=(r_wr[0] - 0.006, r_wr[1] - 0.012, r_wr[2] + 0.020), tip=(r_wr[0] - 0.070, r_wr[1] + 0.275, r_wr[2] + 0.080), size=1.08)
        _arcanum_star(b, "glow", (r_wr[0] - 0.068, r_wr[1] + 0.268, r_wr[2] + 0.084), 0.038, 0.016, points=4)
        # left arm supports a floating ancient tome
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.082, sy - 0.128, 0.060)
        l_wr = (sx + 0.046, sy - 0.108, 0.215)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent", lower_mat="accent", hand_mat="skin", r_upper=0.053, r_elbow=0.049, r_wrist=0.039, joint_mat="accent_dark")
        b.ellipsoid("accent_dark", (l_sh[0] + 0.006, l_sh[1] + 0.002, 0.0), (0.068, 0.064, 0.076), seg=12, rings=7)
        b.torus("silver_edge", (l_wr[0], l_wr[1] - 0.008, l_wr[2] - 0.012), 0.042, 0.011, rot=(72, 0, -8), major_seg=14, minor_seg=6)
        tx, ty, tz = 0.034, sy - 0.088, 0.300
        tome(b, center=(tx, ty, tz), cover_mat="accent_dark", page_mat="parchment", metal_mat="silver_edge", gem_mat="gem", rot=(-10, -10, -6), width=0.255, height=0.320, thick=0.082, open_cover=True)
        _arcanum_star(b, "glow", (tx - 0.025, ty + 0.02, tz + 0.068), 0.060, 0.016, points=4)
        _arcanum_stars(b, tx, ty + 0.10, tz + 0.040, 0.125, 5)
        b.torus("glow", (tx, ty + 0.225, tz), 0.057, 0.009, rot=(82, 0, 0), major_seg=18, minor_seg=6)

    elif role == "ruler":
        a = _arcanum_frame(b, "accent_dark", "cloak_dark", "metal")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        # royal layered violet-and-silver gown
        b.lathe("accent_dark", [(0.32, y0 + 0.015), (0.295, y0 + 0.06), (0.240, y0 + 0.20), (0.184, hip - 0.03), (0.150, hip + 0.035)], seg=24, scale_xz=(1.0, 0.84), cap_bottom=True)
        b.lathe("accent", [(0.292, y0 + 0.095), (0.244, y0 + 0.22), (0.198, y0 + 0.34), (0.160, hip + 0.01)], seg=22, scale_xz=(1.0, 0.842), cap_bottom=True, cap_top=True)
        mark_trim(b, "silver_edge", y0 + 0.075, 0.296, 0.018, 0.84)
        mark_trim(b, "gold", y0 + 0.130, 0.264, 0.010, 0.84)
        b.lathe("metal", [(0.126, y0 + 0.025), (0.096, y0 + 0.20), (0.072, y0 + 0.36), (0.056, hip - 0.005)], seg=16, center=(0, 0, 0.226), rot=(-5, 0, 0), scale_xz=(0.54, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.12 + k * 0.085
            zz = 0.264 - k * 0.017
            _arcanum_star(b, "glow" if k % 2 == 0 else "crystal", (0, yy, zz + 0.025), 0.040, 0.016, points=4)
            b.ellipsoid("gem", (0, yy, zz + 0.036), (0.020, 0.020, 0.016), seg=8, rings=5)
        # constellation mantle: dark violet field and silver star chain
        b.ellipsoid("cloak", (0, sy - 0.010, -0.028), (0.284, 0.114, 0.154), seg=20, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("accent_dark", (side * (0.14 + k * 0.048), sy + 0.028 - k * 0.026, 0.066 + k * 0.008), (0.086 - k * 0.007, 0.052, 0.090), rot=(0, 0, side * (14 + k * 8)), seg=12, rings=7)
                b.ellipsoid("silver_edge", (side * (0.14 + k * 0.048), sy + 0.030 - k * 0.026, 0.154), (0.048, 0.024, 0.016), rot=(0, 0, side * (14 + k * 8)), seg=10, rings=5)
                _arcanum_star(b, "glow", (side * (0.14 + k * 0.048), sy + 0.036 - k * 0.026, 0.168), 0.026, 0.012, points=4)
        # sweeping royal cloak
        b.cape("cloak", top_y=sy + 0.015, bottom_y=y0 + 0.105, top_half=0.245, bottom_half=0.345, z_top=-0.10, z_bottom=-0.245, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("accent", top_y=sy + 0.015, bottom_y=sy - 0.11, top_half=0.262, bottom_half=0.295, z_top=-0.105, z_bottom=-0.178, wrap=0.065, cols=7, rows=4)
        # constellation embroidery: glowing stars joined by fine silver lines on the inner cloak rim
        star_pts = [(-0.20, sy - 0.10, -0.150), (-0.12, sy - 0.18, -0.185), (-0.170, sy - 0.27, -0.225), (-0.07, sy - 0.33, -0.245), (0.06, sy - 0.28, -0.232), (0.12, sy - 0.19, -0.192), (0.20, sy - 0.12, -0.158)]
        for i in range(len(star_pts) - 1):
            b.cylinder_between("silver_edge", star_pts[i], star_pts[i + 1], 0.005, 0.005, seg=5)
        for k, (px, py, pz) in enumerate(star_pts):
            _arcanum_star(b, "glow" if k % 2 == 0 else "crystal_light", (px, py, pz - 0.008), 0.034 if k % 2 == 0 else 0.024, 0.012, points=4)
        # silver-and-gold collar with large amethyst
        b.torus("silver_edge", (0, hip + 0.278, 0.095), 0.120, 0.020, rot=(66, 0, 0), major_seg=22, minor_seg=8)
        b.torus("gold", (0, hip + 0.246, 0.108), 0.088, 0.012, rot=(74, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("crystal", (0, hip + 0.205, 0.186), (0.044, 0.058, 0.030), seg=6, rings=5)
        _arcanum_star(b, "silver_edge", (0, hip + 0.205, 0.174), 0.070, 0.016, points=8)
        _arcanum_stars(b, 0, hip + 0.205, 0.206, 0.100, 5)
        # crystal crown
        crown(b, "silver_edge", "gem", y=hy + hr[1] * 0.66, x_scale=1.0, z_scale=0.98, band_radius=hr[0] * 0.94, spikes=8, tall=0.110, crystal_style=True)
        # three tall central crystals
        for k, (ox, hh) in enumerate(((0.0, 0.165), (-0.060, 0.120), (0.060, 0.120))):
            b.ellipsoid("crystal", (ox, hy + hr[1] * 0.66 + hh * 0.5 + 0.06, 0.020), (0.028 - k * 0.004, hh * 0.5, 0.026), seg=6, rings=5)
            b.ellipsoid("glow", (ox, hy + hr[1] * 0.66 + hh * 0.5 + 0.06, 0.038), (0.012, hh * 0.26, 0.012), seg=6, rings=5)
        for side in (-1, 1):
            b.ellipsoid("gem", (side * (hr[0] + 0.018), hy - hr[1] * 0.42, 0.045), (0.020, 0.036, 0.018), seg=8, rings=6)
        _arcanum_head(b, hy, hr, style="flowing", circlet=None)

        # right arm: royal scepter with levitating crystal orb
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.088, sy - 0.125, 0.030)
        r_wr = (-sx - 0.100, sy - 0.035, 0.148)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="skin", r_upper=0.054, r_elbow=0.050, r_wrist=0.039, joint_mat="silver_edge")
        b.ellipsoid("accent_dark", (r_sh[0] - 0.008, r_sh[1] + 0.002, 0.0), (0.086, 0.074, 0.092), seg=14, rings=8)
        b.ellipsoid("silver_edge", (r_sh[0] - 0.010, r_sh[1] + 0.028, 0.060), (0.044, 0.036, 0.028), seg=10, rings=6)
        _arcanum_star(b, "glow", (r_sh[0] - 0.014, r_sh[1] + 0.055, 0.036), 0.040, 0.018, points=4)
        b.torus("silver_edge", (r_wr[0], r_wr[1], r_wr[2]), 0.046, 0.013, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.038, gy + 0.59, gz + 0.030)
        b.cylinder_between("silver_edge", (gx, gy - 0.11, gz), tip, 0.024, 0.020, seg=12)
        b.ellipsoid("gold", (gx, gy - 0.126, gz), (0.038, 0.038, 0.038), seg=10, rings=6)
        for k in range(3):
            t = 0.30 + k * 0.19
            b.torus("gold", (gx + (tip[0] - gx) * t, gy + (tip[1] - gy) * t, gz + (tip[2] - gz) * t), 0.034, 0.011, major_seg=12, minor_seg=6)
        hx0, hy0, hz0 = tip[0], tip[1] + 0.085, tip[2]
        # crystal orb nested in crescent prongs + orbiting star rings
        b.ellipsoid("crystal", (hx0, hy0, hz0), (0.078, 0.080, 0.078), seg=16, rings=10)
        b.ellipsoid("glow", (hx0, hy0 + 0.010, hz0 + 0.024), (0.040, 0.044, 0.036), seg=12, rings=7)
        b.torus("silver_edge", (hx0, hy0, hz0), 0.096, 0.016, rot=(90, 0, 0), major_seg=22, minor_seg=7)
        b.torus("gold_bright", (hx0, hy0, hz0), 0.108, 0.010, rot=(66, 26, 0), major_seg=22, minor_seg=6)
        for side in (-1, 1):
            for k in range(3):
                _arcanum_star(b, "crystal_light" if k % 2 == 0 else "gold_bright", (hx0 + side * (0.090 + k * 0.020), hy0 + 0.020 + k * 0.035, hz0), 0.038 - k * 0.007, 0.016, points=4)

        # left arm rests on a folded fan of starlight
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.102, sy - 0.125, 0.022)
        l_wr = (sx + 0.062, sy - 0.168, 0.132)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="skin", r_upper=0.054, r_elbow=0.050, r_wrist=0.039, joint_mat="silver_edge")
        b.ellipsoid("accent_dark", (l_sh[0] + 0.008, l_sh[1] + 0.002, 0.0), (0.086, 0.074, 0.092), seg=14, rings=8)
        b.ellipsoid("silver_edge", (l_sh[0] + 0.010, l_sh[1] + 0.028, 0.060), (0.044, 0.036, 0.028), seg=10, rings=6)
        _arcanum_star(b, "glow", (l_sh[0] + 0.014, l_sh[1] + 0.055, 0.036), 0.040, 0.018, points=4)
        b.torus("silver_edge", (l_wr[0], l_wr[1], l_wr[2]), 0.046, 0.013, rot=(32, 0, -22), major_seg=14, minor_seg=6)

    else:  # healer
        a = _arcanum_frame(b, "cloth", "accent", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        # layered white-and-violet aethermender gown
        b.lathe("cloth", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.172, hip - 0.02), (0.146, hip + 0.03)], seg=22, scale_xz=(1.0, 0.83), cap_bottom=True)
        b.lathe("accent", [(0.286, y0 + 0.095), (0.238, y0 + 0.21), (0.194, y0 + 0.33), (0.164, hip + 0.005)], seg=22, scale_xz=(1.0, 0.832), cap_bottom=True, cap_top=True)
        mark_trim(b, "silver_edge", y0 + 0.075, 0.282, 0.020, 0.83)
        mark_trim(b, "crystal_light", y0 + 0.122, 0.263, 0.010, 0.83)
        b.cape("cloth", top_y=hip + 0.14, bottom_y=hip - 0.22, top_half=0.098, bottom_half=0.125, z_top=0.150, z_bottom=0.192, wrap=-0.01, cols=6, rows=6, notch=0.025)
        # silver caduceus-like star sigil on the apron
        _arcanum_star(b, "silver_edge", (0, hip - 0.085, 0.184), 0.078, 0.016, points=4)
        b.ellipsoid("gem", (0, hip - 0.085, 0.198), (0.032, 0.034, 0.016), seg=10, rings=6)
        b.torus("glow", (0, hip - 0.085, 0.190), 0.058, 0.009, rot=(86, 0, 0), major_seg=18, minor_seg=6)
        # pale feathered mantle with crystal-drop points
        b.ellipsoid("cloth_shade", (0, sy - 0.020, -0.035), (0.242, 0.100, 0.140), seg=18, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("cloth" if k % 2 == 0 else "accent_light", (side * (0.11 + k * 0.046), sy + 0.022 - k * 0.018, 0.030 + k * 0.012), (0.082 - k * 0.009, 0.044, 0.070), rot=(0, 0, side * (20 + k * 14)), seg=12, rings=7)
                b.ellipsoid("crystal_light", (side * (0.17 + k * 0.038), sy - 0.020 - k * 0.020, 0.072), (0.018, 0.036, 0.018), seg=8, rings=5)
            _arcanum_star(b, "glow", (side * 0.20, sy + 0.030, 0.085), 0.036, 0.014, points=4)
        b.torus("silver_edge", (0, sy - 0.055, 0.0), 0.222, 0.018, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("crystal", (0, sy - 0.050, 0.148), (0.040, 0.052, 0.024), seg=6, rings=5)
        b.torus("gold", (0, sy - 0.050, 0.142), 0.048, 0.010, rot=(88, 0, 0), major_seg=16, minor_seg=6)
        _arcanum_head(b, hy, hr, style="braids", circlet="metal")
        # healer's crystal drop earrings and little star halo
        for side in (-1, 1):
            b.ellipsoid("crystal_light", (side * (hr[0] + 0.018), hy - hr[1] * 0.42, 0.045), (0.018, 0.040, 0.018), seg=8, rings=5)
        # crystal vial satchel on the right hip, diagonal silver-studded strap
        satchel(b, "leather", "leather_light", "silver_edge", center=(0.245, hip + 0.025, 0.060), rot=(4, -18, -6), scale=1.0, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("leather", (-0.112, sy + 0.030, 0.088), (0.198, hip + 0.095, 0.142), 0.022, 0.022, seg=8)
        b.cylinder_between("leather", (-0.112, sy + 0.030, -0.020), (0.208, hip + 0.095, -0.035), 0.022, 0.022, seg=8)
        b.cylinder_between("leather", (0.222, hip + 0.100, 0.118), (0.245, hip + 0.055, 0.088), 0.022, 0.022, seg=8)
        for k in range(3):
            _arcanum_star(b, "glow", (0.022 - k * 0.070, sy + 0.006 - k * 0.058, 0.160 - k * 0.005), 0.026, 0.012, points=4)

        # right arm raises a glowing violet elixir
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.092, sy - 0.122, 0.068)
        r_wr = (-sx - 0.046, sy - 0.108, 0.215)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.053, r_elbow=0.049, r_wrist=0.039, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.006, r_sh[1] + 0.002, 0.0), (0.068, 0.064, 0.076), seg=12, rings=7)
        b.torus("silver_edge", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.042, 0.012, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        fx, fy, fz = r_wr[0] + 0.014, r_wr[1] + 0.010, r_wr[2] + 0.050
        potion_bottle(b, "gem", "glow", "glass", "cork", "silver_edge", center=(fx, fy, fz), scale=1.10, rot=(6, 0, -8), style="flask")
        for ox, oy, oz, rr in ((-0.108, 0.150, 0.040, 0.015), (0.098, 0.205, 0.015, 0.012), (0.035, -0.185, 0.022, 0.011)):
            _arcanum_star(b, "glow", (fx + ox, fy + oy, fz + oz), rr * 2.0, 0.012, points=4)

        # left hand rests near the satchel
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.102, sy - 0.122, 0.030)
        l_wr = (sx + 0.080, sy - 0.180, 0.125)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.053, r_elbow=0.049, r_wrist=0.039, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.006, l_sh[1] + 0.002, 0.0), (0.068, 0.064, 0.076), seg=12, rings=7)
        b.torus("silver_edge", (l_wr[0], l_wr[1] + 0.012, l_wr[2] - 0.005), 0.042, 0.012, rot=(34, 0, -22), major_seg=14, minor_seg=6)


# ============================================================================
# IRONCLAD — orange / forge-iron Dwarves (male, theme-default pending)
# ============================================================================

IRONCLAD_MATS = [
    ("accent", "#ef7d1a", 0.16, 0.46),
    ("accent_dark", "#a84d0b", 0.14, 0.52),
    ("accent_light", "#ffa64d", 0.12, 0.46),
    ("iron", "#59616d", 0.88, 0.32),
    ("iron_dark", "#343a43", 0.84, 0.40),
    ("iron_light", "#8e99a8", 0.90, 0.26),
    ("steel_edge", "#d8e0ec", 0.92, 0.18, "#a9c4e8", 0.25),
    ("gold", "#e7b04a", 0.86, 0.28),
    ("bronze", "#bd7436", 0.84, 0.32),
    ("skin", "#dba27f", 0.0, 0.62),
    ("beard", "#c96f2a", 0.0, 0.72),
    ("beard_dark", "#8f4515", 0.0, 0.76),
    ("beard_light", "#f0a050", 0.0, 0.68),
    ("eye", "#241a16", 0.0, 0.25),
    ("eye_glow", "#ffb45a", 0.1, 0.2, "#ff9838", 1.5),
    ("mouth", "#7a3a2a", 0.0, 0.6),
    ("cloth", "#f4e4c8", 0.0, 0.86),
    ("cloth_shade", "#c8a982", 0.0, 0.88),
    ("cloak", "#b9540d", 0.05, 0.74),
    ("cloak_dark", "#7d3606", 0.05, 0.78),
    ("leather", "#563624", 0.0, 0.68),
    ("leather_light", "#87603f", 0.0, 0.66),
    ("wood", "#523522", 0.0, 0.76),
    ("parchment", "#f3e4c0", 0.0, 0.82),
    ("fur", "#e8dcc5", 0.0, 0.90),
    ("fur_dark", "#9a8468", 0.0, 0.90),
    ("gem", "#ff8a2a", 0.25, 0.16, "#ff6a14", 1.3),
    ("glow", "#ffc06a", 0.1, 0.18, "#ff9a3c", 2.0),
    ("glass", "#f6e3c4", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
]

IRONCLAD_SPEC = dict(
    bulk=1.24, depth=0.88, leg_len=0.265, torso_h=0.335, shoulder_w=0.425,
    hip_r=0.160, waist_r=0.152, chest_r=0.194, shoulder_r=0.170, neck_r=0.086,
    boot_r=0.076, head_r=0.132, neck_mat="skin", tunic_hips=True,
)


def _ironclad_beard(
    b: MiniBuilder,
    y: float,
    hr: tuple[float, float, float],
    *,
    length: float = 1.0,
    braids: int = 2,
    moustache: bool = True,
    style_mat: str = "beard",
) -> None:
    """Thick sculpted dwarf beard cascading from cheeks to chest."""
    hx, hy, hz = hr
    # central beard mass and layered locks
    b.ellipsoid(style_mat, (0, y - hy * 0.90, hz * 0.78), (hx * 0.78, hy * 0.78, hz * 0.60), seg=18, rings=10)
    b.ellipsoid(style_mat, (0, y - hy * (1.65 + 0.25 * length), hz * 0.80), (hx * 0.66, hy * 0.86 * length, hz * 0.52), seg=18, rings=10)
    b.ellipsoid("beard_light", (0, y - hy * (0.95 + 0.40 * length), hz * 1.12), (hx * 0.44, hy * 0.78 * length, hz * 0.40), seg=16, rings=9)
    for side in (-1, 1):
        b.ellipsoid("beard_dark", (side * hx * 0.62, y - hy * 0.85, hz * 0.60), (hx * 0.36, hy * 0.70, hz * 0.44), rot=(0, 0, side * 12), seg=14, rings=8)
        b.ellipsoid(style_mat, (side * hx * 0.46, y - hy * (1.75 + 0.34 * length), hz * 0.94), (hx * 0.34, hy * 0.74 * length, hz * 0.36), rot=(0, 0, side * 8), seg=14, rings=8)
        b.ellipsoid("beard_light", (side * hx * 0.25, y - hy * (1.85 + 0.42 * length), hz * 1.08), (hx * 0.23, hy * 0.64 * length, hz * 0.26), rot=(0, 0, side * 4), seg=12, rings=7)
        if moustache:
            b.ellipsoid(style_mat, (side * hx * 0.38, y - hy * 0.50, hz * 1.06), (hx * 0.44, hy * 0.20, hz * 0.30), rot=(0, 0, side * 18), seg=12, rings=7)
            b.ellipsoid("beard_light", (side * hx * 0.62, y - hy * 0.64, hz * 1.02), (hx * 0.30, hy * 0.14, hz * 0.24), rot=(0, 0, side * 30), seg=10, rings=6)
    # braided ends with iron rings
    for k in range(braids):
        xk = (k - (braids - 1) / 2) * hx * 0.52
        yend = y - hy * (2.35 + 0.42 * length)
        b.ellipsoid(style_mat, (xk, yend, hz * 0.90), (hx * 0.23, hy * 0.46, hz * 0.26), seg=12, rings=7)
        b.torus("iron" if k % 2 == 0 else "bronze", (xk, yend - hy * 0.30, hz * 0.92), hx * 0.21, 0.018, major_seg=12, minor_seg=6)
        b.ellipsoid(style_mat, (xk, yend - hy * 0.58, hz * 0.88), (hx * 0.16, hy * 0.32, hz * 0.20), seg=12, rings=7)
        b.ellipsoid("gold" if k % 2 == 0 else "bronze", (xk, yend - hy * 0.84, hz * 0.86), (hx * 0.14, hy * 0.16, hz * 0.18), seg=10, rings=6)


def _ironclad_head(
    b: MiniBuilder,
    y: float,
    hr: tuple[float, float, float],
    *,
    helmet: str | None = None,
    beard_length: float = 1.0,
    braids: int = 2,
    goggles: bool = False,
    circlet: str | None = None,
    ears: str = "round",
) -> None:
    hx, hy, hz = hr
    spec = {"head_y": y, "head_r": hr}
    if helmet is None:
        add_human_head(
            b, spec, skin="skin", hair="beard" if False else None, hair_style="short",
            eye="eye", brow_mat="beard_dark", ears=ears, ear_mat="skin",
        )
        # bald crown with a thick orange topknot? keep short cropped hair sides
        b.ellipsoid("beard_dark", (0, y + hy * 0.64, -0.02), (hx * 0.92, hy * 0.30, hz * 0.86), seg=16, rings=8)
    else:
        # face base only under the helm
        b.ellipsoid("skin", (0, y, 0.015), (hx, hy, hz), seg=20, rings=12)
        b.ellipsoid("skin", (0, y - hy * 0.42, 0.045), (hx * 0.80, hy * 0.58, hz * 0.82), seg=16, rings=8)
        for side in (-1, 1):
            b.ellipsoid("eye", (side * hx * 0.38, y + hy * 0.10, hz * 0.945), (hx * 0.16, hy * 0.13, 0.020), seg=10, rings=6)
            b.box("beard_dark", (side * hx * 0.38, y + hy * 0.30, hz * 0.93), (hx * 0.42, hy * 0.075, 0.028), rot=(0, 0, side * -12))
        b.ellipsoid("skin", (0, y - hy * 0.05, hz * 1.02), (hx * 0.18, hy * 0.19, hz * 0.24), seg=10, rings=6)
        if helmet == "winged":
            # forge-iron helm with orange cheek guards, nasal bar and crest
            b.ellipsoid("iron", (0, y + hy * 0.52, 0.0), (hx * 1.10, hy * 0.78, hz * 1.08), seg=20, rings=11)
            b.ellipsoid("iron_dark", (0, y + hy * 0.20, hz * 0.55), (hx * 0.94, hy * 0.38, hz * 0.42), seg=14, rings=8)
            b.torus("bronze", (0, y + hy * 0.22, 0.012), hx * 1.04, 0.018, major_seg=20, minor_seg=7)
            b.box("iron_light", (0, y + hy * 0.04, hz * 1.00), (hx * 0.18, hy * 0.62, 0.034))
            b.ellipsoid("gold", (0, y + hy * 0.24, hz * 1.04), (0.024, 0.030, 0.020), seg=8, rings=5)
            for side in (-1, 1):
                b.ellipsoid("iron_dark", (side * hx * 0.86, y - hy * 0.22, 0.008), (hx * 0.30, hy * 0.50, hz * 0.56), seg=12, rings=7)
                b.torus("bronze", (side * hx * 0.84, y - hy * 0.42, 0.010), hx * 0.26, 0.012, rot=(0, 0, 90), major_seg=12, minor_seg=5)
                for k in range(3):
                    leaf(b, "accent_light" if k == 0 else "accent", (side * (hx * 1.05 + 0.040 + k * 0.030), y + hy * (0.62 + k * 0.16), -0.020 + k * 0.006), (0.095 - k * 0.014, 0.034, 0.020), rot=(0, 0, side * (-14 + k * 24)))
                _ = side
            # orange horsehair crest along the top
            for k in range(4):
                b.ellipsoid("accent", (0, y + hy * (0.95 + k * 0.10), 0.060 - k * 0.070), (0.050, hy * 0.36, 0.052), rot=(-18, 0, 0), seg=12, rings=7)
    if goggles:
        # rune-goggles pushed up on the forehead, with leather strap around the skull
        b.torus("leather", (0, y + hy * 0.36, 0.008), hx * 0.99, 0.020, major_seg=20, minor_seg=6)
        for side in (-1, 1):
            gx, gyy, gz = side * hx * 0.44, y + hy * 0.44, hz * 0.93
            b.torus("bronze", (gx, gyy, gz), hx * 0.36, 0.028, rot=(86, 0, side * -8), major_seg=18, minor_seg=7)
            b.ellipsoid("glow", (gx, gyy, gz + 0.004), (hx * 0.28, hy * 0.28, 0.026), seg=14, rings=7)
            b.ellipsoid("eye", (gx + side * 0.012, gyy + 0.008, gz + 0.034), (hx * 0.11, hy * 0.13, 0.012), seg=8, rings=5)
            b.box("bronze", (side * hx * 0.86, y + hy * 0.40, 0.0), (0.040, 0.046, 0.080))
        b.box("bronze", (0, y + hy * 0.46, hz * 0.99), (hx * 0.24, 0.036, 0.036))
    if circlet:
        b.torus(circlet, (0, y + hy * 0.50, 0.012), hx * 0.98, 0.024, major_seg=20, minor_seg=7)
        b.torus(circlet, (0, y + hy * 0.52, 0.012), hx * 0.94, 0.012, major_seg=20, minor_seg=6)
        # rune teeth rising around the brow
        for k in range(6):
            ang = -math.pi / 2 + (k - 2.5) * 0.46
            cx, cz = math.cos(ang) * hx * 0.96, math.sin(ang) * hz * 0.96 + 0.012
            front = max(0.0, math.sin(ang))
            b.box(circlet, (cx, y + hy * (0.64 + 0.16 * front), cz), (0.050, 0.130 + 0.045 * front, 0.046))
        b.ellipsoid("gem", (0, y + hy * 0.52, hz * 1.06), (0.038, 0.046, 0.024), seg=12, rings=7)
        b.torus("gold", (0, y + hy * 0.52, hz * 1.02), 0.046, 0.010, rot=(90, 0, 0), major_seg=16, minor_seg=6)
    _ironclad_beard(b, y, hr, length=beard_length, braids=braids, moustache=True)


def _ironclad_frame(b: MiniBuilder, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "accent_dark", "iron", radius=0.295)
    spec = IRONCLAD_SPEC
    a = humanoid_frame(b, spec, torso_mat=torso_mat, leg_mat=leg_mat, boot_mat=boot_mat, belt_mat="leather", buckle_mat="bronze")
    a["sx"] = spec["shoulder_w"] * 0.5
    a["spec"] = spec
    return a


def _ironclad_pauldrons(b: MiniBuilder, sx: float, sy: float, mat: str = "iron", trim: str = "bronze", boss: str = "accent") -> None:
    for side in (-1, 1):
        px = side * (sx + 0.014)
        b.ellipsoid("iron_dark", (px, sy + 0.020, -0.008), (0.128, 0.098, 0.136), seg=16, rings=9)
        b.ellipsoid(mat, (px + side * 0.010, sy + 0.022, 0.004), (0.112, 0.084, 0.122), seg=16, rings=9)
        b.torus(trim, (px, sy - 0.018, 0), 0.092, 0.017, rot=(0, 0, 90), major_seg=16, minor_seg=7)
        b.ellipsoid(boss, (px + side * 0.046, sy + 0.046, 0.030), (0.050, 0.050, 0.064), seg=12, rings=7)
        b.ellipsoid(trim, (px + side * 0.050, sy + 0.046, 0.086), (0.022, 0.022, 0.018), seg=8, rings=5)
        for k in range(2):
            b.ellipsoid(trim, (px + side * 0.036, sy + 0.062 + k * 0.020, -0.048 - k * 0.022), (0.036, 0.026, 0.050), seg=10, rings=6)


def build_ironclad(b: MiniBuilder, role: str) -> None:
    add_materials(b, IRONCLAD_MATS)
    sx = IRONCLAD_SPEC["shoulder_w"] * 0.5

    if role == "fighter":
        a = _ironclad_frame(b, "iron", "iron_dark", "iron_dark")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        _ironclad_pauldrons(b, sx, sy, "iron", "bronze", "accent")
        # splinted forge-iron tassets and orange war tabard
        b.cape("accent_dark", top_y=hip + 0.045, bottom_y=hip - 0.185, top_half=0.215, bottom_half=0.285, z_top=0.100, z_bottom=0.148, wrap=-0.02, cols=7, rows=5, notch=0.035)
        b.cape("accent_dark", top_y=hip + 0.045, bottom_y=hip - 0.185, top_half=0.215, bottom_half=0.285, z_top=-0.100, z_bottom=-0.148, wrap=0.02, cols=7, rows=5, notch=0.035)
        b.cape("accent", top_y=hip + 0.050, bottom_y=hip - 0.205, top_half=0.085, bottom_half=0.115, z_top=0.150, z_bottom=0.190, wrap=0.01, cols=5, rows=6, notch=0.025)
        for side in (-1, 1):
            for k in range(3):
                b.extrude("iron", [(-0.052, 0.060), (0.052, 0.060), (0.060, -0.025), (0.0, -0.075), (-0.060, -0.025)], -0.016, 0.016, center=(side * (0.070 + k * 0.060), hip - 0.020 - k * 0.018, 0.132 + k * 0.006), rot=(8, 0, side * (4 + k * 4)))
                b.ellipsoid("bronze", (side * (0.070 + k * 0.060), hip + 0.010 - k * 0.018, 0.152 + k * 0.006), (0.020, 0.020, 0.016), seg=8, rings=5)
        # heavy iron cuirass with orange-hot forge seam and rivets
        b.ellipsoid("iron", (0, hip + 0.250, 0.125), (0.178, 0.132, 0.082), seg=20, rings=11)
        b.torus("iron_dark", (0, hip + 0.300, 0.135), 0.132, 0.018, rot=(74, 0, 0), major_seg=20, minor_seg=7)
        b.torus("steel_edge", (0, hip + 0.235, 0.158), 0.090, 0.012, rot=(88, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("accent", (0, hip + 0.240, 0.196), (0.052, 0.060, 0.026), seg=14, rings=8)
        b.ellipsoid("glow", (0, hip + 0.240, 0.212), (0.026, 0.034, 0.016), seg=10, rings=6)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("bronze", (side * (0.060 + k * 0.036), hip + 0.300 - k * 0.022, 0.182 - k * 0.012), (0.017, 0.017, 0.016), seg=8, rings=5)
        # short forge-orange cloak
        b.cape("cloak", top_y=sy + 0.015, bottom_y=y0 + 0.115, top_half=0.255, bottom_half=0.345, z_top=-0.110, z_bottom=-0.238, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("fur_dark", top_y=sy + 0.018, bottom_y=sy - 0.10, top_half=0.272, bottom_half=0.310, z_top=-0.116, z_bottom=-0.186, wrap=0.065, cols=7, rows=4)
        _ironclad_head(b, hy, hr, helmet="winged", beard_length=0.95, braids=3)

        # right arm: forge-steel broadsword
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.115, sy - 0.125, 0.040)
        r_wr = (-sx - 0.125, sy - 0.005, 0.150)
        arm(b, r_sh, r_el, r_wr, upper_mat="iron_dark", lower_mat="iron", hand_mat="leather", r_upper=0.074, r_elbow=0.066, r_wrist=0.054, joint_mat="iron_dark")
        b.ellipsoid("iron_dark", (r_sh[0] - 0.010, r_sh[1] + 0.012, 0.0), (0.104, 0.094, 0.112), seg=14, rings=8)
        b.torus("bronze", (r_wr[0], r_wr[1], r_wr[2]), 0.060, 0.016, rot=(44, 0, 12), major_seg=14, minor_seg=6)
        b.ellipsoid("leather", (r_wr[0] - 0.006, r_wr[1] - 0.008, r_wr[2] + 0.010), (0.056, 0.060, 0.060), seg=12, rings=7)
        sword(
            b, grip=(r_wr[0] - 0.012, r_wr[1] - 0.012, r_wr[2] + 0.014), tip=(r_wr[0] - 0.125, r_wr[1] + 0.585, r_wr[2] + 0.065),
            blade_mat="steel_edge", guard_mat="iron_dark", grip_mat="leather", pommel_mat="accent",
            blade_w=0.132, blade_t=0.036, guard_w=0.275, style="broad", glow_mat="iron_light",
        )
        b.ellipsoid("glow", (r_wr[0] - 0.010, r_wr[1] + 0.010, r_wr[2] + 0.006), (0.040, 0.044, 0.040), seg=10, rings=6)

        # left arm: orange tower shield
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.112, sy - 0.120, 0.050)
        l_wr = (sx + 0.086, sy - 0.088, 0.205)
        arm(b, l_sh, l_el, l_wr, upper_mat="iron_dark", lower_mat="iron", hand_mat="leather", r_upper=0.074, r_elbow=0.066, r_wrist=0.054, joint_mat="iron_dark")
        b.ellipsoid("iron_dark", (l_sh[0] + 0.010, l_sh[1] + 0.012, 0.0), (0.104, 0.094, 0.112), seg=14, rings=8)
        shield(b, center=(sx + 0.100, sy - 0.092, 0.255), radius=0.238, face_mat="accent", rim_mat="iron", boss_mat="iron_light", accent_mat="iron_dark", shape="tower", rot=(0, -12, 0))
        # forge-anvil/ember emblem on the tower shield
        cx, cy, cz = sx + 0.100, sy - 0.092, 0.310
        b.extrude("iron_dark", [(-0.090, 0.065), (0.090, 0.065), (0.062, 0.010), (0.030, 0.010), (0.052, -0.055), (0.090, -0.070), (0.090, -0.095), (-0.090, -0.095), (-0.090, -0.070), (-0.052, -0.055), (-0.030, 0.010), (-0.062, 0.010)], 0.0, 0.030, center=(cx, cy, cz))
        b.ellipsoid("glow", (cx, cy + 0.075, cz + 0.040), (0.032, 0.050, 0.022), seg=10, rings=6)
        b.ellipsoid("gem", (cx, cy + 0.080, cz + 0.032), (0.022, 0.038, 0.020), seg=8, rings=5)

    elif role == "wise":
        a = _ironclad_frame(b, "accent_dark", "leather", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        # rune-scholar's rugged orange and leather robes
        b.lathe("accent_dark", [(0.320, y0 + 0.015), (0.295, y0 + 0.06), (0.240, y0 + 0.19), (0.186, hip - 0.02), (0.160, hip + 0.03)], seg=22, scale_xz=(1.0, 0.84), cap_bottom=True)
        mark_trim(b, "iron_light", y0 + 0.075, 0.300, 0.018, 0.84)
        mark_trim(b, "accent", y0 + 0.120, 0.280, 0.022, 0.84)
        b.lathe("leather", [(0.300, y0 + 0.100), (0.252, y0 + 0.20), (0.205, y0 + 0.32), (0.174, hip + 0.0)], seg=22, scale_xz=(1.0, 0.845), cap_bottom=True, cap_top=True)
        # front leather rune apron with bronze plates
        b.cape("leather_light", top_y=hip + 0.14, bottom_y=hip - 0.205, top_half=0.100, bottom_half=0.130, z_top=0.160, z_bottom=0.206, wrap=-0.01, cols=6, rows=6, notch=0.02)
        for k in range(4):
            yy = hip - 0.14 + k * 0.076
            b.box("bronze", (0, yy, 0.196 + (k - 1.5) * 0.004), (0.078, 0.054, 0.026), rot=(0, 0, 8 if k % 2 == 0 else -8))
            b.ellipsoid("glow", (0, yy, 0.216 + (k - 1.5) * 0.004), (0.018, 0.024, 0.012), seg=8, rings=5)
        # heavy leather-and-iron shoulder mantle with rune studs
        b.ellipsoid("leather", (0, sy - 0.020, -0.035), (0.288, 0.108, 0.152), seg=18, rings=9)
        for side in (-1, 1):
            b.ellipsoid("iron", (side * (sx + 0.006), sy + 0.014, 0.0), (0.116, 0.078, 0.122), seg=16, rings=9)
            b.torus("bronze", (side * (sx + 0.010), sy - 0.018, 0.0), 0.086, 0.016, rot=(0, 0, 90), major_seg=16, minor_seg=6)
            for k in range(2):
                b.ellipsoid("glow", (side * (0.155 + k * 0.042), sy - 0.022, 0.090 + k * 0.012), (0.020, 0.024, 0.018), seg=8, rings=5)
        b.torus("iron_light", (0, sy - 0.055, 0.0), 0.250, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("bronze", (0, sy - 0.052, 0.162), (0.056, 0.060, 0.026), seg=12, rings=7)
        b.ellipsoid("glow", (0, sy - 0.052, 0.184), (0.028, 0.032, 0.016), seg=10, rings=6)
        # short heavy leather cape for a scholar-engineer
        b.cape("cloak_dark", top_y=sy + 0.010, bottom_y=y0 + 0.135, top_half=0.245, bottom_half=0.33, z_top=-0.105, z_bottom=-0.225, wrap=0.08, cols=8, rows=7, notch=0.045)
        b.cape("fur_dark", top_y=sy + 0.012, bottom_y=sy - 0.09, top_half=0.262, bottom_half=0.295, z_top=-0.112, z_bottom=-0.172, wrap=0.06, cols=7, rows=4)
        _ironclad_head(b, hy, hr, helmet=None, beard_length=1.05, braids=2, goggles=True)
        # top-knot bun with bronze ring (scholar-engineer)
        b.ellipsoid("beard", (0, hy + hr[1] * 1.12, -hr[2] * 0.35), (0.060, 0.062, 0.060), seg=14, rings=8)
        b.torus("bronze", (0, hy + hr[1] * 0.94, -hr[2] * 0.30), 0.056, 0.014, major_seg=14, minor_seg=6)

        # tool loops around the belt: hammer, tongs and rune chisels on left hip
        b.torus("leather_light", (0.170, hip + 0.005, 0.070), 0.044, 0.014, rot=(0, 0, 90), major_seg=12, minor_seg=6)
        b.torus("leather_light", (0.210, hip - 0.030, 0.040), 0.044, 0.014, rot=(0, 0, 90), major_seg=12, minor_seg=6)
        # hammer hanging handle-down
        b.cylinder_between("wood", (0.182, hip + 0.080, 0.095), (0.192, hip - 0.185, 0.118), 0.020, 0.020, seg=8)
        b.box("iron", (0.190, hip + 0.095, 0.095), (0.110, 0.060, 0.066), rot=(0, 0, 6))
        b.ellipsoid("iron_light", (0.190, hip + 0.095, 0.128), (0.030, 0.030, 0.024), seg=8, rings=5)
        # tongs
        for side in (-1, 1):
            b.cylinder_between("iron_dark", (0.220 + side * 0.018, hip + 0.055, 0.060), (0.228 + side * 0.012, hip - 0.175, 0.084 + side * 0.020), 0.012, 0.008, seg=7)
        b.torus("iron_dark", (0.220, hip + 0.055, 0.060), 0.020, 0.009, major_seg=12, minor_seg=5)
        # hanging rune chisel at back hip (other side)
        b.cylinder_between("iron_light", (-0.205, hip + 0.055, 0.072), (-0.215, hip - 0.135, 0.086), 0.018, 0.010, seg=8)
        b.ellipsoid("glow", (-0.216, hip - 0.142, 0.088), (0.014, 0.028, 0.014), seg=8, rings=5)
        for k, yy in enumerate((hip + 0.060, hip + 0.020, hip - 0.020)):
            b.torus("leather_light", (-0.203 - k * 0.002, yy, 0.072 + k * 0.004), 0.032, 0.011, rot=(0, 0, 0), major_seg=12, minor_seg=5)

        # right hand holds heavy rune chisel/marking hammer upright
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.112, sy - 0.122, 0.048)
        r_wr = (-sx - 0.116, sy - 0.035, 0.176)
        arm(b, r_sh, r_el, r_wr, upper_mat="leather", lower_mat="leather", hand_mat="skin", r_upper=0.068, r_elbow=0.062, r_wrist=0.048, joint_mat="leather_light")
        b.ellipsoid("leather_light", (r_sh[0] - 0.008, r_sh[1] + 0.006, 0.0), (0.096, 0.088, 0.104), seg=14, rings=8)
        b.torus("bronze", (r_wr[0], r_wr[1], r_wr[2]), 0.050, 0.014, rot=(48, 0, 10), major_seg=14, minor_seg=6)
        b.cylinder_between("wood", (r_wr[0] - 0.005, r_wr[1] - 0.12, r_wr[2] + 0.006), (r_wr[0] - 0.050, r_wr[1] + 0.320, r_wr[2] + 0.060), 0.024, 0.022, seg=10)
        b.ellipsoid("bronze", (r_wr[0] - 0.005, r_wr[1] - 0.13, r_wr[2] + 0.006), (0.034, 0.038, 0.034), seg=10, rings=6)
        # chisel head: bronze collar, glowing iron blade
        tipx, tipy, tipz = r_wr[0] - 0.050, r_wr[1] + 0.320, r_wr[2] + 0.060
        b.torus("bronze", (tipx, tipy, tipz), 0.036, 0.012, major_seg=12, minor_seg=6)
        b.extrude("steel_edge", [(-0.050, 0.0), (0.050, 0.0), (0.064, 0.095), (-0.064, 0.095)], -0.022, 0.022, center=(tipx, tipy, tipz), rot=(0, 0, 0))
        b.ellipsoid("glow", (tipx, tipy + 0.045, tipz + 0.028), (0.022, 0.040, 0.012), seg=8, rings=5)

        # left arm supports the ancient metal-clasped tome
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.112, sy - 0.130, 0.060)
        l_wr = (sx + 0.060, sy - 0.110, 0.230)
        arm(b, l_sh, l_el, l_wr, upper_mat="leather", lower_mat="leather", hand_mat="skin", r_upper=0.068, r_elbow=0.062, r_wrist=0.048, joint_mat="leather_light")
        b.ellipsoid("leather_light", (l_sh[0] + 0.008, l_sh[1] + 0.006, 0.0), (0.096, 0.088, 0.104), seg=14, rings=8)
        b.torus("bronze", (l_wr[0], l_wr[1] - 0.008, l_wr[2] - 0.012), 0.050, 0.014, rot=(72, 0, -8), major_seg=14, minor_seg=6)
        tome(b, center=(0.040, sy - 0.100, 0.330), cover_mat="leather", page_mat="parchment", metal_mat="iron_light", gem_mat="gem", rot=(-10, -8, -5), width=0.300, height=0.350, thick=0.100, open_cover=True)
        # metal corner straps and rivet dots across the tome
        for side in (-1, 1):
            for k in range(2):
                b.box("iron_dark", (0.040 + side * 0.135, sy - 0.100 + (k - 0.5) * 0.28, 0.355), (0.060, 0.080, 0.022))
        b.ellipsoid("glow", (0.040, sy - 0.070, 0.392), (0.036, 0.044, 0.020), seg=10, rings=6)
        b.torus("bronze", (0.040, sy - 0.070, 0.384), 0.050, 0.010, rot=(88, 0, 0), major_seg=16, minor_seg=6)

    elif role == "ruler":
        a = _ironclad_frame(b, "accent", "iron_dark", "iron_dark")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        _ironclad_pauldrons(b, sx, sy, "iron", "bronze", "gem")
        # king's orange-and-iron royal layers
        b.lathe("cloak_dark", [(0.345, y0 + 0.015), (0.318, y0 + 0.06), (0.258, y0 + 0.20), (0.200, hip - 0.03), (0.168, hip + 0.035)], seg=24, scale_xz=(1.0, 0.86), cap_bottom=True)
        b.lathe("accent", [(0.315, y0 + 0.090), (0.262, y0 + 0.215), (0.214, y0 + 0.33), (0.176, hip + 0.01)], seg=22, scale_xz=(1.0, 0.862), cap_bottom=True, cap_top=True)
        mark_trim(b, "fur", y0 + 0.075, 0.320, 0.018, 0.86)
        mark_trim(b, "gold", y0 + 0.132, 0.286, 0.010, 0.86)
        # central forge-metal coat panel with glowing ember studs
        b.lathe("iron_dark", [(0.135, y0 + 0.025), (0.104, y0 + 0.20), (0.078, y0 + 0.35), (0.060, hip - 0.005)], seg=16, center=(0, 0, 0.244), rot=(-5, 0, 0), scale_xz=(0.58, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.11 + k * 0.084
            zz = 0.282 - k * 0.018
            b.ellipsoid("glow", (0, yy, zz + 0.022), (0.030, 0.036, 0.020), seg=10, rings=6)
            b.torus("bronze", (0, yy, zz + 0.016), 0.038, 0.010, rot=(90, 0, 0), major_seg=14, minor_seg=6)
        # voluminous fur-trimmed orange war cloak
        b.ellipsoid("fur_dark", (0, sy - 0.012, -0.028), (0.322, 0.124, 0.168), seg=20, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("fur" if k % 2 == 0 else "fur_dark", (side * (0.165 + k * 0.050), sy + 0.018 - k * 0.030, 0.070 + k * 0.010), (0.090 - k * 0.008, 0.068, 0.094), seg=12, rings=7)
        b.cape("cloak", top_y=sy + 0.018, bottom_y=y0 + 0.10, top_half=0.280, bottom_half=0.385, z_top=-0.114, z_bottom=-0.265, wrap=0.095, cols=9, rows=9, notch=0.055)
        b.cape("fur", top_y=sy + 0.020, bottom_y=sy - 0.125, top_half=0.298, bottom_half=0.340, z_top=-0.120, z_bottom=-0.198, wrap=0.070, cols=8, rows=5)
        b.cape("fur_dark", top_y=sy + 0.016, bottom_y=sy - 0.085, top_half=0.085, bottom_half=0.100, z_top=-0.138, z_bottom=-0.204, wrap=0.0, cols=4, rows=4)
        # heavy gold-and-iron torc with ember jewel
        b.torus("gold", (0, hip + 0.288, 0.105), 0.150, 0.022, rot=(64, 0, 0), major_seg=24, minor_seg=8)
        b.torus("iron_dark", (0, hip + 0.258, 0.118), 0.108, 0.016, rot=(74, 0, 0), major_seg=20, minor_seg=7)
        b.ellipsoid("gem", (0, hip + 0.208, 0.206), (0.050, 0.060, 0.034), seg=12, rings=8)
        b.torus("gold", (0, hip + 0.208, 0.196), 0.060, 0.012, rot=(90, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("glow", (0, hip + 0.208, 0.228), (0.024, 0.030, 0.016), seg=10, rings=6)
        # iron crown with ember gem over a braided fiery beard
        _ironclad_head(b, hy, hr, helmet=None, beard_length=1.20, braids=3, circlet="iron_dark")
        # crown-specific extra iron spikes and ember gem
        for side in (-1, 1):
            b.box("iron", (side * hr[0] * 0.88, hy + hr[1] * 0.85, 0.020), (0.062, 0.150, 0.070), rot=(0, 0, side * -16))
            b.ellipsoid("gem", (side * hr[0] * 0.92, hy + hr[1] * 0.96, 0.060), (0.022, 0.028, 0.018), seg=8, rings=5)
        b.ellipsoid("glow", (0, hy + hr[1] * 0.78, hr[2] * 1.05), (0.034, 0.054, 0.022), seg=10, rings=6)
        # tall central crown block
        b.box("iron_dark", (0, hy + hr[1] * 1.05, 0.020), (0.105, 0.160, 0.075))
        b.box("bronze", (0, hy + hr[1] * 1.18, 0.020), (0.120, 0.040, 0.086))

        # right arm: royal ember scepter with hammer-like finial
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.115, sy - 0.128, 0.030)
        r_wr = (-sx - 0.128, sy - 0.035, 0.156)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent", lower_mat="iron_dark", hand_mat="skin", r_upper=0.072, r_elbow=0.066, r_wrist=0.052, joint_mat="gold")
        b.ellipsoid("iron", (r_sh[0] - 0.010, r_sh[1] + 0.016, 0.0), (0.126, 0.100, 0.132), seg=14, rings=8)
        b.ellipsoid("gem", (r_sh[0] - 0.014, r_sh[1] + 0.050, 0.060), (0.044, 0.044, 0.040), seg=10, rings=6)
        b.torus("fur", (r_sh[0] - 0.006, r_sh[1] + 0.018, 0.0), 0.105, 0.028, rot=(0, 0, 90), major_seg=16, minor_seg=7)
        b.torus("gold", (r_wr[0], r_wr[1], r_wr[2]), 0.058, 0.016, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.045, gy + 0.60, gz + 0.032)
        b.cylinder_between("iron_dark", (gx, gy - 0.11, gz), tip, 0.028, 0.024, seg=12)
        b.ellipsoid("gold", (gx, gy - 0.126, gz), (0.044, 0.044, 0.044), seg=10, rings=6)
        for k in range(3):
            t = 0.30 + k * 0.19
            b.torus("gold", (gx + (tip[0] - gx) * t, gy + (tip[1] - gy) * t, gz + (tip[2] - gz) * t), 0.040, 0.013, major_seg=12, minor_seg=6)
        hx0, hy0, hz0 = tip[0], tip[1] + 0.075, tip[2]
        # forge-anvil head cradling a large ember crystal
        b.extrude("iron", [(-0.110, 0.070), (0.110, 0.070), (0.076, 0.020), (0.036, 0.020), (0.060, -0.045), (0.100, -0.060), (0.100, -0.085), (-0.100, -0.085), (-0.100, -0.060), (-0.060, -0.045), (-0.036, 0.020), (-0.076, 0.020)], -0.032, 0.032, center=(hx0, hy0, hz0))
        b.ellipsoid("gem", (hx0, hy0 + 0.090, hz0), (0.058, 0.078, 0.052), seg=6, rings=5)
        b.ellipsoid("glow", (hx0, hy0 + 0.098, hz0 + 0.024), (0.030, 0.044, 0.024), seg=10, rings=6)
        b.torus("gold", (hx0, hy0 + 0.012, hz0), 0.092, 0.016, rot=(90, 0, 0), major_seg=20, minor_seg=7)
        for side in (-1, 1):
            b.box("iron", (hx0 + side * 0.135, hy0 + 0.020, hz0), (0.050, 0.165, 0.060), rot=(0, 0, side * -14))
            b.ellipsoid("glow", (hx0 + side * 0.145, hy0 + 0.082, hz0 + 0.036), (0.020, 0.030, 0.016), seg=8, rings=5)

        # left arm rests on belt beside the cloak
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.124, sy - 0.126, 0.022)
        l_wr = (sx + 0.078, sy - 0.170, 0.140)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent", lower_mat="iron_dark", hand_mat="skin", r_upper=0.072, r_elbow=0.066, r_wrist=0.052, joint_mat="gold")
        b.ellipsoid("iron", (l_sh[0] + 0.010, l_sh[1] + 0.016, 0.0), (0.126, 0.100, 0.132), seg=14, rings=8)
        b.ellipsoid("gem", (l_sh[0] + 0.014, l_sh[1] + 0.050, 0.060), (0.044, 0.044, 0.040), seg=10, rings=6)
        b.torus("fur", (l_sh[0] + 0.006, l_sh[1] + 0.018, 0.0), 0.105, 0.028, rot=(0, 0, 90), major_seg=16, minor_seg=7)
        b.torus("gold", (l_wr[0], l_wr[1], l_wr[2]), 0.058, 0.016, rot=(32, 0, -22), major_seg=14, minor_seg=6)

    else:  # healer
        a = _ironclad_frame(b, "cloth", "leather", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hr = a["head_r"]
        # orange-and-cream forge-mender robes
        b.lathe("cloth", [(0.335, y0 + 0.015), (0.308, y0 + 0.06), (0.252, y0 + 0.19), (0.194, hip - 0.02), (0.166, hip + 0.03)], seg=22, scale_xz=(1.0, 0.84), cap_bottom=True)
        mark_trim(b, "accent", y0 + 0.075, 0.314, 0.022, 0.84)
        mark_trim(b, "bronze", y0 + 0.122, 0.292, 0.010, 0.84)
        b.lathe("accent", [(0.302, y0 + 0.100), (0.254, y0 + 0.205), (0.208, y0 + 0.32), (0.176, hip + 0.0)], seg=22, scale_xz=(1.0, 0.845), cap_bottom=True, cap_top=True)
        # cream healer's apron with orange-cross sigil
        b.cape("cloth", top_y=hip + 0.14, bottom_y=hip - 0.195, top_half=0.104, bottom_half=0.136, z_top=0.166, z_bottom=0.212, wrap=-0.01, cols=6, rows=6, notch=0.02)
        b.torus("bronze", (0, hip - 0.080, 0.214), 0.070, 0.014, rot=(86, 0, 0), major_seg=18, minor_seg=6)
        b.box("accent", (0, hip - 0.080, 0.218), (0.092, 0.026, 0.016))
        b.box("accent", (0, hip - 0.080, 0.218), (0.026, 0.112, 0.016))
        b.ellipsoid("glow", (0, hip - 0.080, 0.230), (0.026, 0.030, 0.016), seg=10, rings=6)
        # fur-and-leather mantle over the shoulders
        b.ellipsoid("fur_dark", (0, sy - 0.020, -0.035), (0.280, 0.108, 0.150), seg=18, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("fur" if k % 2 == 0 else "fur_dark", (side * (0.145 + k * 0.050), sy + 0.016 - k * 0.026, 0.060 + k * 0.010), (0.088 - k * 0.008, 0.060, 0.090), seg=12, rings=7)
            b.ellipsoid("iron", (side * (sx + 0.006), sy + 0.034, 0.048), (0.090, 0.062, 0.076), seg=14, rings=8)
            b.ellipsoid("bronze", (side * (sx + 0.036), sy + 0.062, 0.074), (0.040, 0.040, 0.036), seg=10, rings=6)
        b.torus("bronze", (0, sy - 0.055, 0.0), 0.250, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("gem", (0, sy - 0.052, 0.160), (0.054, 0.060, 0.026), seg=12, rings=7)
        b.ellipsoid("glow", (0, sy - 0.052, 0.180), (0.030, 0.034, 0.018), seg=10, rings=6)
        _ironclad_head(b, hy, hr, helmet=None, beard_length=1.10, braids=2)
        # healer's leather headband with small bronze lamp/cross badge and orange cloth tie
        b.torus("leather", (0, hy + hr[1] * 0.44, 0.010), hr[0] * 0.99, 0.018, major_seg=20, minor_seg=6)
        b.ellipsoid("bronze", (0, hy + hr[1] * 0.46, hr[2] * 1.02), (0.044, 0.046, 0.022), seg=10, rings=6)
        b.box("glow", (0, hy + hr[1] * 0.46, hr[2] * 1.04 + 0.010), (0.042, 0.012, 0.010))
        b.box("glow", (0, hy + hr[1] * 0.46, hr[2] * 1.04 + 0.010), (0.012, 0.054, 0.010))
        for k in range(2):
            leaf(b, "accent", (hr[0] + 0.030 + k * 0.022, hy + hr[1] * (0.50 + k * 0.12), -0.045), (0.070 - k * 0.010, 0.038, 0.022), rot=(0, 0, -28 - k * 16))

        # medicine satchel with glowing orange vials, strap across the barrel chest
        satchel(b, "leather", "leather_light", "bronze", center=(0.285, hip + 0.020, 0.060), rot=(4, -18, -6), scale=1.05, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("leather", (-0.128, sy + 0.034, 0.108), (0.232, hip + 0.095, 0.170), 0.030, 0.030, seg=8)
        b.cylinder_between("leather", (-0.128, sy + 0.034, -0.020), (0.242, hip + 0.095, -0.035), 0.030, 0.030, seg=8)
        b.cylinder_between("leather", (0.255, hip + 0.100, 0.140), (0.285, hip + 0.055, 0.100), 0.030, 0.030, seg=8)
        # two small potion vials clipped to the strap at the chest
        for k, side in enumerate((-1, 1)):
            vx, vy, vz = side * 0.060, sy - 0.070 - k * 0.020, 0.192
            potion_bottle(b, "gem", "glow", "glass", "cork", "bronze", center=(vx, vy, vz), scale=0.52, rot=(6, 0, side * 8), style="vial")
            b.torus("leather_light", (vx, vy - 0.018, vz - 0.020), 0.030, 0.010, major_seg=12, minor_seg=5)

        # right arm raises a glowing orange flask
        r_sh = (-sx - 0.012, sy, 0.0)
        r_el = (-sx - 0.112, sy - 0.126, 0.070)
        r_wr = (-sx - 0.050, sy - 0.108, 0.235)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.070, r_elbow=0.064, r_wrist=0.050, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.008, r_sh[1] + 0.006, 0.0), (0.098, 0.088, 0.104), seg=14, rings=8)
        b.torus("accent", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.054, 0.015, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        fx, fy, fz = r_wr[0] + 0.016, r_wr[1] + 0.010, r_wr[2] + 0.060
        potion_bottle(b, "gem", "glow", "glass", "cork", "bronze", center=(fx, fy, fz), scale=1.22, rot=(6, 0, -8), style="flask")
        for ox, oy, oz, rr in ((-0.125, 0.165, 0.045, 0.016), (0.112, 0.220, 0.015, 0.013), (0.040, -0.200, 0.024, 0.012)):
            b.ellipsoid("glow", (fx + ox, fy + oy, fz + oz), (rr, rr * 1.2, rr), seg=8, rings=5)

        # left hand rests on the satchel flap
        l_sh = (sx + 0.012, sy, 0.0)
        l_el = (sx + 0.120, sy - 0.126, 0.030)
        l_wr = (sx + 0.094, sy - 0.182, 0.135)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.070, r_elbow=0.064, r_wrist=0.050, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.008, l_sh[1] + 0.006, 0.0), (0.098, 0.088, 0.104), seg=14, rings=8)
        b.torus("accent", (l_wr[0], l_wr[1] + 0.012, l_wr[2] - 0.005), 0.054, 0.015, rot=(34, 0, -22), major_seg=14, minor_seg=6)
