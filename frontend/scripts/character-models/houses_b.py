"""Eldergrove, Arcanum and Ironclad miniature sculpts."""

from __future__ import annotations

import math

from forge_lib import MiniBuilder
from common import add_materials, mark_trim
from parts import (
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
# ELDERGROVE — golden-leaf dryads (female, theme-default pending confirmation)
# ============================================================================

ELDERGROVE_MATS = [
    ("accent", "#e0b414", 0.18, 0.42),
    ("accent_dark", "#9c760b", 0.15, 0.50),
    ("gold_leaf", "#f2c63f", 0.42, 0.30),
    ("gold_bright", "#ffe58a", 0.35, 0.24, "#ffd75a", 0.45),
    ("bark", "#6e4c30", 0.0, 0.82),
    ("bark_dark", "#47301f", 0.0, 0.86),
    ("bark_light", "#9d774d", 0.0, 0.80),
    ("skin_wood", "#cfa779", 0.0, 0.68),
    ("leaf", "#559f4b", 0.05, 0.62),
    ("leaf_dark", "#2f703a", 0.05, 0.66),
    ("leaf_light", "#8bc85f", 0.05, 0.58),
    ("moss", "#7c9b4d", 0.0, 0.88),
    ("blossom", "#f7c8d4", 0.0, 0.62),
    ("flower_center", "#ffe27a", 0.1, 0.44),
    ("cloth", "#f0e5c6", 0.0, 0.86),
    ("cloth_shade", "#cbb88f", 0.0, 0.88),
    ("wood", "#583a25", 0.0, 0.76),
    ("parchment", "#f5e6bf", 0.0, 0.82),
    ("eye", "#2e2412", 0.0, 0.28),
    ("eye_glow", "#c7ff8a", 0.1, 0.2, "#8ee85c", 1.4),
    ("mouth", "#7e4a3a", 0.0, 0.58),
    ("gem", "#ffd75a", 0.25, 0.18, "#ffd24a", 1.0),
    ("glow", "#fff29a", 0.1, 0.2, "#ffe36b", 1.9),
    ("glass", "#f4f2cf", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
]


def _eldergrove_flower(b: MiniBuilder, center: tuple[float, float, float], size: float = 1.0, petals: int = 5, mat: str = "blossom") -> None:
    cx, cy, cz = center
    for k in range(petals):
        a = 2 * math.pi * k / petals
        leaf(b, mat, (cx + math.cos(a) * 0.026 * size, cy + math.sin(a) * 0.026 * size, cz), (0.030 * size, 0.018 * size, 0.014 * size), rot=(0, 0, math.degrees(a)))
    b.ellipsoid("flower_center", (cx, cy, cz + 0.012 * size), (0.020 * size, 0.020 * size, 0.016 * size), seg=10, rings=6)


def _eldergrove_spec() -> dict:
    return dict(
        bulk=0.95, depth=0.74, leg_len=0.36, torso_h=0.30, shoulder_w=0.32,
        hip_r=0.130, waist_r=0.100, chest_r=0.144, shoulder_r=0.120, neck_r=0.056,
        boot_r=0.055, head_r=0.110, neck_mat="skin_wood",
    )


def _eldergrove_frame(b: MiniBuilder, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "accent_dark", "leaf", radius=0.275)
    spec = _eldergrove_spec()
    a = humanoid_frame(b, spec, torso_mat=torso_mat, leg_mat=leg_mat, boot_mat=boot_mat, belt_mat="bark", buckle_mat="gold_leaf")
    a["spec"] = spec
    a["sx"] = spec["shoulder_w"] * 0.5
    return a


def _eldergrove_head(b: MiniBuilder, y: float, hr: tuple[float, float, float], *, crown_style: str = "leaves", blossoms: bool = True) -> None:
    hx, hy, hz = hr
    # wooden dryad face with soft cheek planes
    b.ellipsoid("skin_wood", (0, y, 0.015), (hx, hy, hz), seg=20, rings=12)
    b.ellipsoid("skin_wood", (0, y - hy * 0.40, 0.040), (hx * 0.74, hy * 0.52, hz * 0.78), seg=16, rings=8)
    # eyes, brows, nose, lips
    for side in (-1, 1):
        b.ellipsoid("eye", (side * hx * 0.37, y + hy * 0.08, hz * 0.975), (hx * 0.15, hy * 0.12, 0.020), seg=10, rings=6)
        b.ellipsoid("eye_glow", (side * hx * 0.37, y + hy * 0.09, hz * 1.02), (hx * 0.075, hy * 0.07, 0.012), seg=8, rings=5)
        b.box("bark_dark", (side * hx * 0.38, y + hy * 0.29, hz * 0.93), (hx * 0.38, hy * 0.065, 0.024), rot=(0, 0, side * -10))
        # pointed leafy ear-fins
        leaf(b, "leaf_dark", (side * (hx + 0.036), y + hy * 0.06, -0.012), (0.070, 0.032, 0.022), rot=(0, side * -18, side * 28))
        b.ellipsoid("skin_wood", (side * (hx + 0.012), y + hy * 0.02, 0.008), (0.025, 0.040, 0.026), seg=10, rings=6)
    b.ellipsoid("skin_wood", (0, y - hy * 0.05, hz * 1.02), (hx * 0.15, hy * 0.19, hz * 0.22), seg=10, rings=6)
    b.ellipsoid("blossom", (0, y - hy * 0.49, hz * 0.94), (hx * 0.26, hy * 0.09, 0.024), seg=10, rings=5)
    # mossy/leafy hair volume, then layered golden-green leaves as locks
    b.ellipsoid("leaf_dark", (0, y + hy * 0.14, -0.035), (hx * 1.08, hy * 1.04, hz * 0.98), seg=18, rings=10)
    b.ellipsoid("leaf", (0, y - hy * 0.48, -hz * 0.86), (hx * 1.02, hy * 1.46, hz * 0.48), seg=16, rings=10)
    for side in (-1, 1):
        b.ellipsoid("leaf_dark", (side * hx * 0.86, y - hy * 0.30, -0.012), (hx * 0.34, hy * 1.10, hz * 0.40), seg=12, rings=8)
        for k in range(3):
            leaf(b, "leaf" if k % 2 == 0 else "leaf_light", (side * (hx * 0.98 + k * 0.012), y - hy * (0.18 + k * 0.46), hz * 0.10 - k * 0.03), (0.060, 0.115 - k * 0.012, 0.020), rot=(6, 0, side * (20 + k * 8)))
    # leafy fringe across the forehead
    for k, ox in enumerate((-0.065, -0.025, 0.028, 0.066)):
        leaf(b, "leaf_light" if k % 2 == 0 else "leaf", (ox, y + hy * 0.52 - abs(ox) * 0.20, hz * 0.86), (0.040, 0.072, 0.022), rot=(-18, 0, (-1) ** k * 30))
    # twig crown / branch circlet
    b.torus("bark" if crown_style == "leaves" else "gold_leaf", (0, y + hy * 0.52, 0.012), hx * 0.99, 0.015, major_seg=20, minor_seg=6)
    for side in (-1, 1):
        # branching twigs (antler-like) with leaves and blossoms
        base = (side * hx * 0.62, y + hy * 0.60, 0.0)
        mid = (side * (hx + 0.060), y + hy * 1.06, -0.010)
        tip = (side * (hx + 0.108), y + hy * 1.54, -0.030)
        b.cylinder_between("bark" if crown_style == "leaves" else "gold_leaf", base, mid, 0.020, 0.014, seg=8)
        b.cylinder_between("bark" if crown_style == "leaves" else "gold_leaf", mid, tip, 0.014, 0.007, seg=8)
        b.cylinder_between("bark" if crown_style == "leaves" else "gold_leaf", mid, (side * (hx + 0.165), y + hy * 1.05, 0.020), 0.012, 0.006, seg=8)
        for k, (lx, ly, lz) in enumerate((
            (side * (hx + 0.050), y + hy * 1.18, 0.004),
            (side * (hx + 0.150), y + hy * 1.12, 0.018),
            (side * (hx + 0.108), y + hy * 1.50, -0.026),
            (side * (hx + 0.068), y + hy * 0.90, -0.004),
        )):
            leaf(b, "gold_leaf" if crown_style == "gold" or k % 2 == 0 else "leaf_light", (lx, ly, lz), (0.044, 0.072, 0.018), rot=(0, 0, side * (24 if k % 2 == 0 else -34)))
        if crown_style == "gold":
            b.ellipsoid("gem", tip, (0.022, 0.035, 0.020), seg=8, rings=6)
    b.ellipsoid("glow" if crown_style == "gold" else "gem", (0, y + hy * 0.53, hz * 0.99), (0.028, 0.040, 0.020), seg=10, rings=6)
    if blossoms:
        for side in (-1, 1):
            _eldergrove_flower(b, (side * (hx + 0.045), y + hy * 0.30, -hz * 0.35), 0.72)
            _eldergrove_flower(b, (side * (hx + 0.090), y + hy * 1.20, 0.02), 0.60, mat="flower_center")


def build_eldergrove(b: MiniBuilder, role: str) -> None:
    add_materials(b, ELDERGROVE_MATS)

    if role == "fighter":
        a = _eldergrove_frame(b, "bark_light", "bark", "bark_dark")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # layered living-leaf war skirt
        for layer, (mat, yy, rr, n) in enumerate((("leaf_dark", hip - 0.015, 0.165, 9), ("leaf", hip - 0.070, 0.185, 9), ("leaf_light", hip - 0.125, 0.205, 9))):
            for k in range(n):
                ang = (2 * math.pi * k / n) + layer * 0.18
                px, pz = math.sin(ang) * rr * 0.88, math.cos(ang) * rr * 0.78
                leaf(b, mat, (px, yy, pz), (0.078 - layer * 0.004, 0.110, 0.024), rot=(22, math.degrees(ang) * (1 if abs(math.cos(ang)) > 0.1 else 0), -math.degrees(ang) * 0.7))
        # bark cuirass with growth rings, golden sap heart
        b.ellipsoid("bark", (0, hip + 0.235, 0.108), (0.136, 0.108, 0.064), seg=18, rings=10)
        for k, yy in enumerate((hip + 0.180, hip + 0.235, hip + 0.288)):
            b.torus("bark_dark", (0, yy, 0.118), 0.118 - abs(k - 1) * 0.020, 0.012, rot=(78, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("gold_leaf", (0, hip + 0.238, 0.166), (0.040, 0.048, 0.022), seg=12, rings=7)
        b.ellipsoid("glow", (0, hip + 0.238, 0.180), (0.020, 0.026, 0.014), seg=10, rings=6)
        # leaf pauldrons
        for side in (-1, 1):
            px = side * (sx + 0.022)
            for k in range(3):
                leaf(b, "leaf_dark" if k == 0 else "leaf_light", (px + side * (0.028 + k * 0.018), sy + 0.010 + k * 0.010, -0.018 + k * 0.020), (0.090 - k * 0.010, 0.076, 0.036), rot=(0, 0, side * (-38 + k * 30)))
            b.ellipsoid("bark_dark", (px, sy + 0.018, 0.0), (0.070, 0.060, 0.078), seg=14, rings=8)
            _eldergrove_flower(b, (px + side * 0.040, sy + 0.070, 0.070), 0.62)
        # moss-lined pelt/cloak of broad leaves
        b.cape("leaf_dark", top_y=sy + 0.015, bottom_y=y0 + 0.13, top_half=0.215, bottom_half=0.300, z_top=-0.095, z_bottom=-0.215, wrap=0.075, cols=8, rows=7, notch=0.045)
        for k in range(3):
            leaf(b, "leaf", (0.0, sy - 0.10 - k * 0.115, -0.190 - k * 0.010), (0.080, 0.155, 0.028), rot=(-4, 0, 0))
        _eldergrove_head(b, hy, hr, crown_style="leaves", blossoms=True)
        # leafy shoulder ascot hiding neckline
        for side in (-1, 1):
            leaf(b, "leaf", (side * 0.070, hip + 0.305, 0.120), (0.055, 0.080, 0.024), rot=(-10, 0, side * 48))

        # golden leaf-shaped sword in right hand
        r_sh = (-sx - 0.010, sy, 0.0)
        r_el = (-sx - 0.088, sy - 0.115, 0.035)
        r_wr = (-sx - 0.095, sy - 0.010, 0.130)
        arm(b, r_sh, r_el, r_wr, upper_mat="bark", lower_mat="bark_light", hand_mat="skin_wood", r_upper=0.046, r_elbow=0.042, r_wrist=0.036, joint_mat="bark_dark")
        b.ellipsoid("leaf_dark", (r_sh[0] - 0.016, r_sh[1] + 0.005, 0.0), (0.065, 0.064, 0.072), seg=12, rings=7)
        leaf(b, "leaf_light", (r_sh[0] - 0.040, r_sh[1] + 0.018, 0.036), (0.050, 0.085, 0.026), rot=(0, 0, 34))
        b.torus("gold_leaf", (r_wr[0], r_wr[1], r_wr[2]), 0.038, 0.011, rot=(50, 0, 12), major_seg=14, minor_seg=6)
        sword(
            b, grip=(r_wr[0] - 0.008, r_wr[1] - 0.010, r_wr[2] + 0.012), tip=(r_wr[0] - 0.105, r_wr[1] + 0.56, r_wr[2] + 0.060),
            blade_mat="gold_leaf", guard_mat="bark_dark", grip_mat="bark", pommel_mat="gem",
            blade_w=0.108, blade_t=0.030, guard_w=0.21, style="leaf", glow_mat="glow",
        )
        for k in range(2):
            leaf(b, "leaf", (r_wr[0] - 0.010 - k * 0.040, r_wr[1] + 0.070 + k * 0.030, r_wr[2] + 0.028), (0.032, 0.070, 0.018), rot=(0, 0, -52 - k * 18))

        # living-bark shield in left hand
        l_sh = (sx + 0.010, sy, 0.0)
        l_el = (sx + 0.088, sy - 0.105, 0.040)
        l_wr = (sx + 0.070, sy - 0.066, 0.168)
        arm(b, l_sh, l_el, l_wr, upper_mat="bark", lower_mat="bark_light", hand_mat="skin_wood", r_upper=0.046, r_elbow=0.042, r_wrist=0.036, joint_mat="bark_dark")
        b.ellipsoid("leaf_dark", (l_sh[0] + 0.016, l_sh[1] + 0.005, 0.0), (0.065, 0.064, 0.072), seg=12, rings=7)
        leaf(b, "leaf_light", (l_sh[0] + 0.040, l_sh[1] + 0.018, 0.036), (0.050, 0.085, 0.026), rot=(0, 0, -34))
        shield(b, center=(sx + 0.085, sy - 0.092, 0.200), radius=0.195, face_mat="bark", rim_mat="bark_dark", boss_mat="gold_leaf", accent_mat="leaf_dark", shape="leaf", rot=(0, -14, 0))
        # shield face living leaves + flower
        cx, cy, cz = sx + 0.085, sy - 0.092, 0.242
        for side in (-1, 1):
            for k in range(2):
                leaf(b, "leaf" if k == 0 else "gold_leaf", (cx + side * (0.038 + k * 0.025), cy + 0.060 - k * 0.085, cz + 0.010), (0.040, 0.078, 0.016), rot=(0, 0, side * (30 + k * 26)))
        _eldergrove_flower(b, (cx, cy + 0.075, cz + 0.030), 0.78, mat="gold_bright")

    elif role == "wise":
        a = _eldergrove_frame(b, "leaf", "cloth_shade", "bark")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # layered moss-green scholar's robe with cream botanical stole
        b.lathe("leaf_dark", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.172, hip - 0.02), (0.144, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "gold_leaf", y0 + 0.075, 0.282, 0.016, 0.82)
        mark_trim(b, "leaf_light", y0 + 0.118, 0.264, 0.022, 0.82)
        b.lathe("leaf", [(0.275, y0 + 0.105), (0.235, y0 + 0.20), (0.190, y0 + 0.32), (0.168, hip - 0.005)], seg=22, scale_xz=(1.0, 0.825), cap_bottom=True, cap_top=True)
        b.cape("cloth", top_y=hip + 0.14, bottom_y=hip - 0.22, top_half=0.098, bottom_half=0.125, z_top=0.150, z_bottom=0.195, wrap=-0.01, cols=6, rows=6, notch=0.025)
        # vine winding up the stole with tiny leaves
        vine = [(-0.080, hip - 0.14, 0.196), (0.055, hip - 0.05, 0.196), (-0.050, hip + 0.05, 0.180), (0.060, hip + 0.14, 0.164), (-0.040, hip + 0.23, 0.148)]
        for i in range(len(vine) - 1):
            b.cylinder_between("bark", vine[i], vine[i + 1], 0.012, 0.012, seg=7)
            mx, my, mz = (vine[i][0] + vine[i + 1][0]) / 2, (vine[i][1] + vine[i + 1][1]) / 2, (vine[i][2] + vine[i + 1][2]) / 2
            leaf(b, "gold_leaf" if i % 2 == 0 else "leaf_light", (mx + 0.030 * (-1) ** i, my, mz + 0.012), (0.038, 0.058, 0.016), rot=(0, 0, 58 * (-1) ** i))
        _eldergrove_flower(b, (0, hip + 0.12, 0.178), 0.72, mat="blossom")
        # mossy leaf mantle over the shoulders
        for side in (-1, 1):
            for k in range(3):
                leaf(b, "leaf" if k % 2 == 0 else "leaf_light", (side * (0.12 + k * 0.048), sy + 0.015 - k * 0.016, 0.030 + k * 0.012), (0.082 - k * 0.010, 0.060, 0.034), rot=(0, 0, side * (24 + k * 16)))
            _eldergrove_flower(b, (side * 0.205, sy + 0.032, 0.070), 0.62, mat="gold_bright")
        b.torus("bark", (0, sy - 0.055, 0.0), 0.215, 0.016, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("gold_leaf", (0, sy - 0.050, 0.145), (0.046, 0.052, 0.022), seg=12, rings=6)
        # scholar's flower circlet and blossoms woven into the leaf hair
        _eldergrove_head(b, hy, hr, crown_style="leaves", blossoms=True)
        _eldergrove_flower(b, (0, hy + hr[1] * 0.56, hr[2] * 1.02), 0.92, mat="gold_bright")

        # right arm with leafy quill
        r_sh = (-sx - 0.010, sy, 0.0)
        r_el = (-sx - 0.088, sy - 0.118, 0.050)
        r_wr = (-sx - 0.098, sy - 0.030, 0.170)
        arm(b, r_sh, r_el, r_wr, upper_mat="leaf", lower_mat="leaf", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="leaf_dark")
        b.ellipsoid("leaf_light", (r_sh[0] - 0.012, r_sh[1] + 0.004, 0.0), (0.068, 0.064, 0.074), seg=12, rings=7)
        leaf(b, "gold_leaf", (r_sh[0] - 0.038, r_sh[1] + 0.022, 0.034), (0.048, 0.078, 0.022), rot=(0, 0, 34))
        b.torus("gold_leaf", (r_wr[0], r_wr[1], r_wr[2]), 0.040, 0.011, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        quill(b, "leaf_light", "bark", grip=(r_wr[0] - 0.006, r_wr[1] - 0.012, r_wr[2] + 0.018), tip=(r_wr[0] - 0.070, r_wr[1] + 0.265, r_wr[2] + 0.078), size=1.05)
        for k in range(2):
            leaf(b, "gold_leaf", (r_wr[0] - 0.040 - k * 0.022, r_wr[1] + 0.205 + k * 0.030, r_wr[2] + 0.086), (0.034, 0.060, 0.016), rot=(0, 0, -58 - k * 16))
        # left arm holds vine-wrapped tome
        l_sh = (sx + 0.010, sy, 0.0)
        l_el = (sx + 0.082, sy - 0.124, 0.058)
        l_wr = (sx + 0.045, sy - 0.105, 0.212)
        arm(b, l_sh, l_el, l_wr, upper_mat="leaf", lower_mat="leaf", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="leaf_dark")
        b.ellipsoid("leaf_light", (l_sh[0] + 0.012, l_sh[1] + 0.004, 0.0), (0.068, 0.064, 0.074), seg=12, rings=7)
        leaf(b, "gold_leaf", (l_sh[0] + 0.038, l_sh[1] + 0.022, 0.034), (0.048, 0.078, 0.022), rot=(0, 0, -34))
        b.torus("gold_leaf", (l_wr[0], l_wr[1] - 0.008, l_wr[2] - 0.012), 0.040, 0.011, rot=(72, 0, -8), major_seg=14, minor_seg=6)
        tx, ty, tz = 0.032, sy - 0.105, 0.298
        tome(b, center=(tx, ty, tz), cover_mat="leaf_dark", page_mat="parchment", metal_mat="gold_leaf", gem_mat="gem", rot=(-12, -10, -7), width=0.255, height=0.315, thick=0.082, open_cover=True)
        # living vines wrapping the tome cover and spine
        for pts, mat in (
            ([(-0.105, ty + 0.12, tz + 0.070), (-0.08, ty + 0.03, tz + 0.086), (-0.108, ty - 0.06, tz + 0.074), (-0.07, ty - 0.13, tz + 0.060)], "bark"),
            ([(0.075, ty + 0.13, tz + 0.068), (0.110, ty + 0.05, tz + 0.080), (0.080, ty - 0.04, tz + 0.086), (0.108, ty - 0.12, tz + 0.070)], "bark_dark"),
        ):
            for i in range(len(pts) - 1):
                b.cylinder_between(mat, pts[i], pts[i + 1], 0.011, 0.011, seg=7)
                mx, my, mz = (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2, (pts[i][2] + pts[i + 1][2]) / 2
                leaf(b, "leaf_light" if i % 2 == 0 else "gold_leaf", (mx + (0.022 if mat == "bark" else -0.022), my, mz + 0.010), (0.034, 0.054, 0.014), rot=(0, 0, 60 if mat == "bark" else -60))
        _eldergrove_flower(b, (tx, ty + 0.02, tz + 0.088), 0.78, mat="gold_bright")
        # hand-picked flower charm at the waist
        for k in range(2):
            _eldergrove_flower(b, (0.165 - k * 0.02, hip - 0.02 - k * 0.065, 0.155 - k * 0.005), 0.58, mat="blossom" if k == 0 else "gold_bright")

    elif role == "ruler":
        a = _eldergrove_frame(b, "cloth", "leaf_dark", "bark")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # golden-leaf gown: cream and leaf-green royal layers with gold filigree
        b.lathe("leaf_dark", [(0.315, y0 + 0.015), (0.29, y0 + 0.06), (0.238, y0 + 0.20), (0.182, hip - 0.03), (0.148, hip + 0.035)], seg=24, scale_xz=(1.0, 0.84), cap_bottom=True)
        b.lathe("cloth", [(0.285, y0 + 0.10), (0.238, y0 + 0.22), (0.196, y0 + 0.34), (0.162, hip + 0.005)], seg=22, scale_xz=(1.0, 0.845), cap_bottom=True, cap_top=True)
        mark_trim(b, "gold_leaf", y0 + 0.075, 0.292, 0.018, 0.84)
        mark_trim(b, "gold_bright", y0 + 0.130, 0.270, 0.010, 0.84)
        b.lathe("gold_leaf", [(0.126, y0 + 0.025), (0.098, y0 + 0.20), (0.075, y0 + 0.36), (0.058, hip - 0.005)], seg=16, center=(0, 0, 0.225), rot=(-5, 0, 0), scale_xz=(0.56, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.12 + k * 0.085
            zz = 0.264 - k * 0.017
            b.ellipsoid("gem", (0, yy, zz + 0.025), (0.025, 0.031, 0.018), seg=10, rings=6)
            _eldergrove_flower(b, (0, yy - 0.046, zz + 0.014), 0.62, mat="gold_bright")
        # golden leaf mantle around shoulders
        for side in (-1, 1):
            for k in range(4):
                leaf(b, "gold_leaf" if k % 2 == 0 else "gold_bright", (side * (0.105 + k * 0.044), sy + 0.030 - k * 0.022, 0.010 + k * 0.018), (0.098 - k * 0.010, 0.086 - k * 0.006, 0.030), rot=(0, 0, side * (16 + k * 20)))
                leaf(b, "gold_leaf" if k % 2 == 0 else "leaf", (side * (0.100 + k * 0.044), sy + 0.030 - k * 0.022, -0.060 + k * 0.012), (0.092 - k * 0.010, 0.082, 0.030), rot=(0, 0, side * (18 + k * 18)))
        b.ellipsoid("gold_leaf", (0, sy - 0.020, 0.04), (0.230, 0.075, 0.125), seg=20, rings=9)
        # leaf-green royal train/cloak
        b.cape("leaf_dark", top_y=sy + 0.015, bottom_y=y0 + 0.11, top_half=0.245, bottom_half=0.34, z_top=-0.10, z_bottom=-0.245, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("gold_leaf", top_y=sy + 0.025, bottom_y=sy - 0.11, top_half=0.255, bottom_half=0.295, z_top=-0.105, z_bottom=-0.175, wrap=0.065, cols=7, rows=4)
        # leaf collar / necklace
        b.torus("gold_leaf", (0, hip + 0.275, 0.095), 0.120, 0.020, rot=(66, 0, 0), major_seg=22, minor_seg=8)
        b.ellipsoid("glow", (0, hip + 0.212, 0.182), (0.045, 0.054, 0.028), seg=12, rings=8)
        for side in (-1, 1):
            for k in range(2):
                leaf(b, "gold_bright", (side * (0.048 + k * 0.036), hip + 0.200 - k * 0.010, 0.168 - k * 0.008), (0.056, 0.028, 0.020), rot=(0, 0, side * (30 + k * 26)))
        # crown of golden branches and blossoms
        _eldergrove_head(b, hy, hr, crown_style="gold", blossoms=True)
        _eldergrove_flower(b, (0, hy + hr[1] * 0.57, hr[2] * 1.04), 1.05, mat="gold_bright")
        for side in (-1, 1):
            b.ellipsoid("gem", (side * (hr[0] + 0.020), hy - hr[1] * 0.38, 0.045), (0.020, 0.034, 0.016), seg=8, rings=6)

        # right arm: golden scepter topped with a glowing sunseed orb
        r_sh = (-sx - 0.010, sy, 0.0)
        r_el = (-sx - 0.092, sy - 0.120, 0.030)
        r_wr = (-sx - 0.105, sy - 0.035, 0.145)
        arm(b, r_sh, r_el, r_wr, upper_mat="leaf_dark", lower_mat="cloth", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="gold_leaf")
        b.ellipsoid("gold_leaf", (r_sh[0] - 0.016, r_sh[1] + 0.010, 0.0), (0.082, 0.070, 0.088), seg=14, rings=8)
        for k in range(2):
            leaf(b, "leaf", (r_sh[0] - 0.050 - k * 0.022, r_sh[1] + 0.025 + k * 0.028, 0.030), (0.058, 0.030, 0.026), rot=(0, -12, -44 - k * 18))
        b.torus("gold_leaf", (r_wr[0], r_wr[1], r_wr[2]), 0.040, 0.012, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.040, gy + 0.58, gz + 0.030)
        b.cylinder_between("bark", (gx, gy - 0.11, gz), tip, 0.024, 0.021, seg=12)
        for k in range(3):
            yy = gy - 0.05 + k * 0.19
            b.torus("gold_leaf", (gx + (tip[0] - gx) * (yy - gy) / 0.58, yy, gz + (tip[2] - gz) * (yy - gy) / 0.58), 0.034, 0.010, major_seg=12, minor_seg=6)
        # sunseed orb cradled by bark prongs and golden leaves
        hx0, hy0, hz0 = tip[0], tip[1] + 0.035, tip[2]
        b.ellipsoid("glow", (hx0, hy0, hz0), (0.080, 0.082, 0.078), seg=20, rings=12)
        b.torus("gold_leaf", (hx0, hy0, hz0), 0.086, 0.016, rot=(90, 0, 0), major_seg=22, minor_seg=7)
        b.torus("gold_leaf", (hx0, hy0, hz0), 0.086, 0.014, rot=(0, 0, 0), major_seg=22, minor_seg=7)
        for side in (-1, 1):
            for k in range(3):
                leaf(b, "gold_leaf" if k % 2 == 0 else "gold_bright", (hx0 + side * (0.080 + k * 0.020), hy0 + 0.025 + k * 0.036, hz0), (0.085 - k * 0.010, 0.032, 0.022), rot=(0, 0, side * (26 + k * 26)))
        # small floating seed motes
        for ox, oy, oz, rr in ((0.11, 0.15, 0.02, 0.016), (-0.12, 0.12, 0.00, 0.013), (0.03, 0.19, 0.03, 0.011)):
            b.ellipsoid("glow", (hx0 + ox, hy0 + oy, hz0 + oz), (rr, rr * 1.2, rr), seg=8, rings=5)

        # left arm rests among the golden mantle leaves
        l_sh = (sx + 0.010, sy, 0.0)
        l_el = (sx + 0.110, sy - 0.125, 0.020)
        l_wr = (sx + 0.062, sy - 0.165, 0.130)
        arm(b, l_sh, l_el, l_wr, upper_mat="leaf_dark", lower_mat="cloth", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="gold_leaf")
        b.ellipsoid("gold_leaf", (l_sh[0] + 0.016, l_sh[1] + 0.010, 0.0), (0.082, 0.070, 0.088), seg=14, rings=8)
        for k in range(2):
            leaf(b, "leaf", (l_sh[0] + 0.050 + k * 0.022, l_sh[1] + 0.025 + k * 0.028, 0.030), (0.058, 0.030, 0.026), rot=(0, 12, 44 + k * 18))
        b.torus("gold_leaf", (l_wr[0], l_wr[1], l_wr[2]), 0.040, 0.012, rot=(32, 0, -22), major_seg=14, minor_seg=6)

    else:  # healer
        a = _eldergrove_frame(b, "cloth", "leaf", "bark")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # cream-and-leaf healer's gown with golden marigold apron
        b.lathe("cloth", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.172, hip - 0.02), (0.146, hip + 0.03)], seg=22, scale_xz=(1.0, 0.83), cap_bottom=True)
        b.lathe("leaf", [(0.285, y0 + 0.10), (0.238, y0 + 0.22), (0.194, y0 + 0.33), (0.164, hip + 0.005)], seg=22, scale_xz=(1.0, 0.83), cap_bottom=True, cap_top=True)
        mark_trim(b, "gold_leaf", y0 + 0.075, 0.282, 0.020, 0.83)
        mark_trim(b, "gold_bright", y0 + 0.120, 0.264, 0.010, 0.83)
        b.cape("gold_leaf", top_y=hip + 0.13, bottom_y=hip - 0.22, top_half=0.098, bottom_half=0.125, z_top=0.150, z_bottom=0.190, wrap=-0.01, cols=6, rows=6, notch=0.02)
        _eldergrove_flower(b, (0, hip - 0.08, 0.178), 0.92, mat="gold_bright")
        for k in range(2):
            leaf(b, "leaf_light", (0.068 * (-1) ** k, hip - 0.13, 0.172), (0.044, 0.080, 0.020), rot=(0, 0, 48 * (-1) ** k))
        # leaf mantle with flowers
        for side in (-1, 1):
            for k in range(3):
                leaf(b, "leaf" if k % 2 == 0 else "leaf_light", (side * (0.12 + k * 0.048), sy + 0.012 - k * 0.018, 0.030 + k * 0.012), (0.082 - k * 0.010, 0.060, 0.034), rot=(0, 0, side * (24 + k * 16)))
            _eldergrove_flower(b, (side * 0.210, sy + 0.034, 0.072), 0.66, mat="blossom" if side < 0 else "gold_bright")
        b.torus("gold_leaf", (0, sy - 0.055, 0.0), 0.213, 0.017, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("glow", (0, sy - 0.050, 0.146), (0.046, 0.052, 0.022), seg=12, rings=6)
        # flower-crowned leafy hair
        _eldergrove_head(b, hy, hr, crown_style="leaves", blossoms=True)
        # satchel with golden/green vials, trailing vines and herbs
        satchel(b, "bark", "bark_light", "gold_leaf", center=(0.245, hip + 0.025, 0.060), rot=(4, -18, -6), scale=1.0, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("bark", (-0.110, sy + 0.030, 0.085), (0.195, hip + 0.095, 0.140), 0.022, 0.022, seg=8)
        b.cylinder_between("bark", (-0.110, sy + 0.030, -0.020), (0.205, hip + 0.095, -0.035), 0.022, 0.022, seg=8)
        b.cylinder_between("bark", (0.220, hip + 0.100, 0.115), (0.242, hip + 0.055, 0.086), 0.022, 0.022, seg=8)
        for k, side in enumerate((-1, 1)):
            b.cylinder_between("bark_dark", (0.210 + side * 0.055, hip + 0.085, 0.070), (0.195 + side * 0.085, hip + 0.185, 0.080), 0.010, 0.007, seg=7)
            leaf(b, "leaf", (0.185 + side * 0.095, hip + 0.205, 0.082), (0.045, 0.080, 0.018), rot=(0, 0, side * 30 + 15))
            leaf(b, "gold_leaf", (0.215 + side * 0.075, hip + 0.180, 0.082), (0.040, 0.065, 0.016), rot=(0, 0, side * -30))
            _eldergrove_flower(b, (0.200 + side * 0.065, hip + 0.150, 0.090), 0.65, mat="blossom" if k == 0 else "gold_bright")

        # right arm raises a glowing golden dew flask
        r_sh = (-sx - 0.010, sy, 0.0)
        r_el = (-sx - 0.092, sy - 0.122, 0.068)
        r_wr = (-sx - 0.045, sy - 0.108, 0.215)
        arm(b, r_sh, r_el, r_wr, upper_mat="leaf", lower_mat="leaf", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="leaf_dark")
        b.ellipsoid("leaf_light", (r_sh[0] - 0.012, r_sh[1] + 0.004, 0.0), (0.068, 0.064, 0.074), seg=12, rings=7)
        leaf(b, "gold_leaf", (r_sh[0] - 0.038, r_sh[1] + 0.022, 0.034), (0.048, 0.078, 0.022), rot=(0, 0, 34))
        b.torus("gold_leaf", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.040, 0.012, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        potion_bottle(b, "gem", "glow", "glass", "cork", "gold_leaf", center=(r_wr[0] + 0.014, r_wr[1] + 0.010, r_wr[2] + 0.050), scale=1.08, rot=(6, 0, -8), style="flask")
        for ox, oy, oz, rr in ((-0.105, 0.145, 0.038, 0.013), (0.092, 0.195, 0.015, 0.011), (0.030, -0.175, 0.022, 0.010)):
            b.ellipsoid("glow", (r_wr[0] + ox, r_wr[1] + oy, r_wr[2] + 0.050 + oz), (rr, rr * 1.2, rr), seg=8, rings=5)
        # left hand rests on the satchel
        l_sh = (sx + 0.010, sy, 0.0)
        l_el = (sx + 0.102, sy - 0.122, 0.030)
        l_wr = (sx + 0.076, sy - 0.178, 0.120)
        arm(b, l_sh, l_el, l_wr, upper_mat="leaf", lower_mat="leaf", hand_mat="skin_wood", r_upper=0.050, r_elbow=0.047, r_wrist=0.038, joint_mat="leaf_dark")
        b.ellipsoid("leaf_light", (l_sh[0] + 0.012, l_sh[1] + 0.004, 0.0), (0.068, 0.064, 0.074), seg=12, rings=7)
        leaf(b, "gold_leaf", (l_sh[0] + 0.038, l_sh[1] + 0.022, 0.034), (0.048, 0.078, 0.022), rot=(0, 0, -34))
        b.torus("gold_leaf", (l_wr[0], l_wr[1] + 0.012, l_wr[2] - 0.005), 0.040, 0.012, rot=(34, 0, -22), major_seg=14, minor_seg=6)
