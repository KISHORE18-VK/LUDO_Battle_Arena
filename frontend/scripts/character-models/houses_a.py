"""Valkyrie, Drakonis and Northwolf miniature sculpts."""

from __future__ import annotations

import math

from forge_lib import MiniBuilder
from common import add_materials, mark_trim
from parts import (
    BASE_TOP,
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
# VALKYRIE — red / silver Norse shieldmaidens (female, human-like)
# ============================================================================

VALKYRIE_MATS = [
    ("accent", "#e63946", 0.12, 0.48),
    ("accent_dark", "#9f1f2e", 0.08, 0.58),
    ("cloth", "#f4e8d4", 0.0, 0.86),
    ("cloth_shade", "#d9c7ab", 0.0, 0.88),
    ("metal", "#cdd7e2", 0.90, 0.26),
    ("metal_dark", "#707d8c", 0.82, 0.36),
    ("silver_edge", "#eef5ff", 0.88, 0.18, "#bcd8ff", 0.35),
    ("chain", "#7e8794", 0.72, 0.46),
    ("gold", "#e9b949", 0.86, 0.27),
    ("gold_bright", "#ffe08a", 0.55, 0.22),
    ("skin", "#f2c6a0", 0.0, 0.62),
    ("hair", "#e8c36a", 0.05, 0.52),
    ("hair_dark", "#c79b45", 0.05, 0.55),
    ("eye", "#2a2030", 0.0, 0.28),
    ("mouth", "#9c4a4a", 0.0, 0.55),
    ("leather", "#6a402b", 0.0, 0.68),
    ("leather_light", "#9a6a47", 0.0, 0.66),
    ("wood", "#5e3a24", 0.0, 0.74),
    ("parchment", "#f3e2b5", 0.0, 0.82),
    ("gem", "#ff4d5e", 0.25, 0.18, "#ff273c", 0.6),
    ("glow", "#ffd76a", 0.1, 0.2, "#ffcf5c", 1.5),
    ("glass", "#d6eef5", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
    ("fur", "#f4efe4", 0.0, 0.92),
    ("cloak", "#b5283a", 0.0, 0.78),
    ("cloak_dark", "#7a1927", 0.0, 0.80),
    ("stone", "#8c8982", 0.0, 0.8),
    ("feather", "#fbf7ec", 0.05, 0.6),
]


def _valkyrie_spec() -> dict:
    return dict(
        bulk=0.98,
        depth=0.75,
        leg_len=0.345,
        torso_h=0.31,
        shoulder_w=0.325,
        hip_r=0.134,
        waist_r=0.104,
        chest_r=0.150,
        shoulder_r=0.126,
        neck_r=0.058,
        boot_r=0.056,
        head_r=0.112,
    )


def _valkyrie_showcase(b: MiniBuilder, role: str, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "metal_dark", "gold", radius=0.275)
    spec = _valkyrie_spec()
    a = humanoid_frame(
        b,
        spec,
        torso_mat=torso_mat,
        leg_mat=leg_mat,
        boot_mat=boot_mat,
        belt_mat="leather",
        buckle_mat="gold",
    )
    a["spec"] = spec
    # shoulder-height cape/short mantle helper anchor
    a["cape_top"] = a["shoulder_y"] + 0.015
    return a


def build_valkyrie(b: MiniBuilder, role: str) -> None:
    add_materials(b, VALKYRIE_MATS)
    s = _valkyrie_spec()
    sx = s["shoulder_w"] * 0.5
    sh = s  # readability in formulas below

    if role == "fighter":
        a = _valkyrie_showcase(b, role, "metal", "leather", "metal_dark")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hx, hyr, hz = a["head_r"]

        # chainmail skirt panels and tassets
        b.cape("accent", top_y=a["waist_y"] - 0.005, bottom_y=hip - 0.05, top_half=0.24, bottom_half=0.30, z_top=-0.075, z_bottom=-0.11, wrap=0.02, cols=7, rows=5, center_x=0.0, notch=0.04)
        b.cape("accent", top_y=a["waist_y"] - 0.005, bottom_y=hip - 0.05, top_half=0.24, bottom_half=0.30, z_top=0.075, z_bottom=0.11, wrap=-0.02, cols=7, rows=5, center_x=0.0, notch=0.04)
        for side in (-1, 1):
            b.extrude("metal", [(-0.06, 0.12), (0.06, 0.12), (0.075, -0.03), (0.0, -0.14), (-0.075, -0.03)], -0.018, 0.018, center=(side * 0.11, hip - 0.02, 0.105), rot=(8, 0, side * 4))
            b.ellipsoid("gold", (side * 0.11, hip + 0.055, 0.128), (0.024, 0.024, 0.018), seg=8, rings=5)

        # breastplate details: upper chest plate, collar trim, rune pendant
        b.ellipsoid("metal", (0, hip + 0.245, 0.105), (0.132, 0.105, 0.060), seg=18, rings=10)
        b.torus("gold", (0, hip + 0.285, 0.115), 0.080, 0.012, rot=(78, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("gem", (0, hip + 0.245, 0.165), (0.030, 0.036, 0.020), seg=10, rings=6)
        b.torus("gold", (0, hip + 0.245, 0.158), 0.038, 0.008, rot=(90, 0, 0), major_seg=14, minor_seg=6)

        # pauldrons
        for side in (-1, 1):
            px = side * (sx + 0.018)
            b.ellipsoid("metal", (px, sy + 0.015, 0.0), (0.092, 0.074, 0.105), seg=16, rings=9)
            b.ellipsoid("gold", (px + side * 0.042, sy + 0.035, 0.0), (0.045, 0.050, 0.070), seg=10, rings=6)
            b.torus("gold", (px, sy - 0.02, 0), 0.076, 0.012, rot=(0, 0, 90), major_seg=16, minor_seg=6)

        # winged helm: silver dome + nasal guard + gold wing feathers
        b.ellipsoid("metal", (0, hy + hyr * 0.52, 0.010), (hx * 1.08, hyr * 0.78, hz * 1.08), seg=20, rings=11)
        b.ellipsoid("metal", (0, hy + hyr * 0.22, hz * 0.52), (hx * 0.92, hyr * 0.36, hz * 0.40), seg=14, rings=7)
        b.torus("gold", (0, hy + hyr * 0.24, 0.012), hx * 1.02, 0.014, major_seg=20, minor_seg=7)
        b.box("metal", (0, hy + hyr * 0.03, hz * 0.99), (0.026, 0.10, 0.022))
        for side in (-1, 1):
            b.ellipsoid("metal_dark", (side * hx * 0.60, hy + hyr * 0.45, -0.01), (0.045, 0.075, 0.085), seg=12, rings=7)
            for k in range(4):
                leaf(
                    b,
                    "gold" if k % 2 == 0 else "metal",
                    (side * (hx * 1.02 + 0.030 + k * 0.034), hy + hyr * (0.62 + k * 0.12), -0.015 + k * 0.008),
                    (0.088 - k * 0.010, 0.027, 0.012),
                    rot=(0, 0, side * (-12 + k * 20)),
                )
            # braids hanging below helm
            for k in range(3):
                b.ellipsoid("hair", (side * hx * 0.86, hy - hyr * (0.66 + k * 0.32), -0.02), (hx * 0.22, hyr * 0.28, hz * 0.24), seg=10, rings=6)
                b.torus("gold", (side * hx * 0.86, hy - hyr * (0.80 + k * 0.32), -0.02), hx * 0.20, 0.008, major_seg=10, minor_seg=5)

        add_face_visible = True
        # actual face sits under helm front; eyes visible via cheeks
        for side in (-1, 1):
            b.ellipsoid("eye", (side * hx * 0.36, hy + hyr * 0.05, hz * 1.01 + 0.012), (hx * 0.15, hyr * 0.10, 0.018), seg=8, rings=5)

        # long red cape behind
        b.cape("cloak", top_y=sy + 0.02, bottom_y=y0 + 0.10, top_half=0.215, bottom_half=0.31, z_top=-0.095, z_bottom=-0.235, wrap=0.075, cols=8, rows=8, notch=0.045)
        b.cape("cloak_dark", top_y=sy + 0.01, bottom_y=y0 + 0.18, top_half=0.07, bottom_half=0.09, z_top=-0.125, z_bottom=-0.240, wrap=0.0, cols=4, rows=6)

        # arms and weapons -----------------------------------------------------------------
        # right arm holds sword upright at her right side (viewer left: x negative)
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.088, sy - 0.115, 0.035)
        r_wr = (-sx - 0.095, sy - 0.020, 0.125)
        arm(b, r_sh, r_el, r_wr, upper_mat="chain", lower_mat="metal", hand_mat="leather", r_upper=0.052, r_elbow=0.046, r_wrist=0.040, joint_mat="metal_dark")
        # cloaked sleeve cap over upper arm
        b.ellipsoid("accent", (-sx - 0.045, sy - 0.055, 0.0), (0.062, 0.085, 0.070), seg=12, rings=7)
        b.torus("gold", (r_wr[0], r_wr[1] - 0.005, r_wr[2]), 0.050, 0.014, rot=(58, 0, 12), major_seg=14, minor_seg=6)
        sword(
            b,
            grip=(r_wr[0] - 0.010, r_wr[1] - 0.005, r_wr[2] + 0.005),
            tip=(r_wr[0] - 0.095, r_wr[1] + 0.52, r_wr[2] + 0.055),
            blade_mat="metal",
            guard_mat="gold",
            grip_mat="leather",
            pommel_mat="gold",
            blade_w=0.086,
            blade_t=0.028,
            guard_w=0.22,
            style="broad",
            glow_mat="silver_edge",
        )
        b.extrude("gem", [(0, 0.028), (0.020, 0), (0, -0.028), (-0.020, 0)], -0.006, 0.006, center=(r_wr[0] + 0.005, r_wr[1] + 0.175, r_wr[2] + 0.024), rot=(0, 0, 14))

        # left arm bears round red/silver shield
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.088, sy - 0.108, 0.035)
        l_wr = (sx + 0.070, sy - 0.070, 0.170)
        arm(b, l_sh, l_el, l_wr, upper_mat="chain", lower_mat="metal", hand_mat="leather", r_upper=0.052, r_elbow=0.046, r_wrist=0.040, joint_mat="metal_dark")
        b.ellipsoid("accent", (sx + 0.045, sy - 0.055, 0.0), (0.062, 0.085, 0.070), seg=12, rings=7)
        shield(b, center=(sx + 0.085, sy - 0.095, 0.205), radius=0.185, face_mat="accent", rim_mat="metal", boss_mat="gold", accent_mat="metal", shape="round", rot=(0, -14, 0))
        # raven emblem on shield face
        b.ellipsoid("metal_dark", (sx + 0.085, sy - 0.085, 0.342), (0.042, 0.060, 0.018), seg=12, rings=6)
        for side in (-1, 1):
            b.ellipsoid("metal_dark", (sx + 0.085 + side * 0.05, sy - 0.065, 0.342), (0.050, 0.024, 0.016), rot=(0, 0, side * 26), seg=10, rings=5)

    elif role == "wise":
        a = _valkyrie_showcase(b, role, "cloth", "cloth_shade", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hx, hyr, hz = a["head_r"]

        # long layered sage robe and red sash
        b.lathe("cloth", [(0.29, y0 + 0.015), (0.265, y0 + 0.055), (0.22, y0 + 0.17), (0.17, hip - 0.02), (0.142, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "gold", y0 + 0.070, 0.265, 0.016, 0.82)
        mark_trim(b, "accent", y0 + 0.115, 0.252, 0.020, 0.82)
        # front tabard panel in accent with gold rune braid
        b.extrude("accent", [(-0.075, 0.44), (0.075, 0.44), (0.095, 0.02), (0.0, -0.055), (-0.095, 0.02)], -0.022, 0.022, center=(0, y0 + 0.20, 0.235), rot=(6, 0, 0))
        for k in range(4):
            yy = y0 + 0.10 + k * 0.09
            zz = 0.268 - k * 0.007
            b.torus("gold", (0, yy, zz), 0.034, 0.010, rot=(90, 0, 0), major_seg=14, minor_seg=6)
            b.box("gold", (0, yy, zz + 0.014), (0.050, 0.014, 0.014), rot=(0, 0, 35 if k % 2 == 0 else -35))
        # hip rope belt + tassels
        for side in (-1, 1):
            b.cylinder_between("gold", (side * 0.075, a["waist_y"] - 0.02, 0.145), (side * 0.10, a["waist_y"] - 0.17, 0.18), 0.018, 0.024, seg=8)
            b.ellipsoid("gold", (side * 0.10, a["waist_y"] - 0.185, 0.185), (0.032, 0.042, 0.032), seg=10, rings=6)

        # cloak-shawl over shoulders
        b.ellipsoid("cloth_shade", (0, sy - 0.015, -0.045), (0.235, 0.110, 0.135), seg=18, rings=9)
        b.torus("accent", (0, sy - 0.045, 0.0), 0.215, 0.022, rot=(12, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("accent", (0, sy - 0.040, 0.135), (0.050, 0.060, 0.025), seg=12, rings=6)
        b.ellipsoid("gold", (0, sy - 0.040, 0.158), (0.034, 0.040, 0.020), seg=10, rings=6)

        # head with braided blonde hair and slim scholar circlet
        from parts import add_human_head

        add_human_head(b, {**s, "head_y": hy, "head_r": a["head_r"]}, skin="skin", hair="hair", hair_style="braids", brow_mat="hair_dark", eye="eye")
        for side in (-1, 1):
            b.torus("gold", (side * hx * 0.90, hy - hyr * 0.98, 0.10), 0.022, 0.009, rot=(90, 0, 0), major_seg=10, minor_seg=5)
        b.torus("gold", (0, hy + hyr * 0.50, 0.020), hx * 0.96, 0.013, major_seg=20, minor_seg=6)
        b.ellipsoid("gem", (0, hy + hyr * 0.50, hz * 0.96 + 0.014), (0.028, 0.032, 0.018), seg=10, rings=6)
        b.ellipsoid("gem", (0, hy + hyr * 0.50, -hz * 0.95 - 0.010), (0.024, 0.028, 0.018), seg=10, rings=6)

        # arms: right hand holds quill, left hand supports open tome
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.085, sy - 0.115, 0.045)
        r_wr = (-sx - 0.100, sy - 0.030, 0.170)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.058, r_elbow=0.055, r_wrist=0.043, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.010, r_sh[1] - 0.015, 0.0), (0.074, 0.078, 0.080), seg=12, rings=7)
        b.torus("gold", (r_wr[0], r_wr[1] - 0.015, r_wr[2]), 0.042, 0.012, rot=(40, 0, 10), major_seg=14, minor_seg=6)
        quill(b, "feather", "leather", grip=(r_wr[0] - 0.008, r_wr[1] - 0.010, r_wr[2] + 0.020), tip=(r_wr[0] - 0.080, r_wr[1] + 0.265, r_wr[2] + 0.085), size=1.05)

        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.085, sy - 0.125, 0.060)
        l_wr = (sx + 0.045, sy - 0.105, 0.215)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.058, r_elbow=0.055, r_wrist=0.043, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.010, l_sh[1] - 0.015, 0.0), (0.074, 0.078, 0.080), seg=12, rings=7)
        b.torus("gold", (l_wr[0], l_wr[1] - 0.010, l_wr[2] - 0.01), 0.042, 0.012, rot=(72, 0, -8), major_seg=14, minor_seg=6)
        tome(b, center=(0.035, sy - 0.105, 0.305), cover_mat="accent_dark", page_mat="parchment", metal_mat="gold", gem_mat="gem", rot=(-14, -12, -8), width=0.26, height=0.325, thick=0.085, open_cover=True)
        # rune stones hanging from the book chain / belt
        for i, (ox, oy) in enumerate(((-0.14, 0.0), (-0.175, -0.055), (0.145, -0.02))):
            b.ellipsoid("stone", (ox, a["waist_y"] + 0.03 + oy, 0.11), (0.042, 0.052, 0.030), rot=(0, 0, (i - 1) * 18), seg=10, rings=6)
            b.box("gold", (ox, a["waist_y"] + 0.03 + oy, 0.138), (0.014, 0.038, 0.010), rot=(0, 0, (i - 1) * 18 * 2))

    elif role == "ruler":
        a = _valkyrie_showcase(b, role, "accent", "cloth", "gold")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hx, hyr, hz = a["head_r"]

        # royal crimson gown with gold-embroidered panels and fur mantle
        b.lathe("accent", [(0.31, y0 + 0.015), (0.29, y0 + 0.06), (0.235, y0 + 0.20), (0.18, hip - 0.03), (0.145, hip + 0.035)], seg=24, scale_xz=(1.0, 0.84), cap_bottom=True)
        mark_trim(b, "gold", y0 + 0.075, 0.283, 0.018, 0.84)
        mark_trim(b, "gold", y0 + 0.125, 0.262, 0.010, 0.84)
        b.lathe("gold", [(0.125, y0 + 0.025), (0.10, y0 + 0.20), (0.075, y0 + 0.37), (0.058, hip - 0.005)], seg=16, center=(0, 0, 0.225), rot=(-5, 0, 0), scale_xz=(0.56, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.12 + k * 0.085
            zz = 0.268 - k * 0.018
            b.ellipsoid("gem", (0, yy, zz + 0.025), (0.025, 0.030, 0.018), seg=10, rings=6)
            b.torus("gold_bright", (0, yy, zz + 0.020), 0.032, 0.008, rot=(90, 0, 0), major_seg=12, minor_seg=5)
        # fur-trimmed royal mantle
        b.ellipsoid("fur", (0, sy - 0.012, -0.02), (0.27, 0.105, 0.145), seg=20, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("fur", (side * (0.19 + k * 0.025), sy - 0.085 - k * 0.020, 0.03 + k * 0.015), (0.058, 0.050, 0.058), seg=12, rings=7)
        b.cape("cloak", top_y=sy + 0.015, bottom_y=y0 + 0.11, top_half=0.235, bottom_half=0.33, z_top=-0.10, z_bottom=-0.24, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("fur", top_y=sy + 0.020, bottom_y=sy - 0.12, top_half=0.245, bottom_half=0.275, z_top=-0.105, z_bottom=-0.175, wrap=0.06, cols=7, rows=4)
        # royal necklaces
        for rr, yy in ((0.092, hip + 0.255), (0.110, hip + 0.225)):
            b.torus("gold", (0, yy, 0.095), rr, 0.012, rot=(72, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("gem", (0, hip + 0.205, 0.168), (0.036, 0.044, 0.020), seg=10, rings=6)
        b.torus("gold", (0, hip + 0.205, 0.160), 0.042, 0.008, rot=(90, 0, 0), major_seg=14, minor_seg=6)

        from parts import add_human_head

        add_human_head(b, {**s, "head_y": hy, "head_r": a["head_r"]}, skin="skin", hair="hair", hair_style="flowing", brow_mat="hair_dark", eye="eye")
        for side in (-1, 1):
            b.ellipsoid("hair", (side * hx * 1.02, hy - hyr * 0.95, -0.03), (hx * 0.22, hyr * 1.28, hz * 0.26), seg=12, rings=7)
        # winged gold crown
        crown(b, "gold", "gem", y=hy + hyr * 0.64, x_scale=1.05, z_scale=0.98, band_radius=hx * 0.94, spikes=8, tall=0.105, wing_style=True)
        # drop earrings
        for side in (-1, 1):
            b.ellipsoid("gem", (side * (hx + 0.022), hy - hyr * 0.38, 0.045), (0.020, 0.032, 0.018), seg=8, rings=6)

        # right hand: royal scepter with raven gem; left hand rests at hip/robe
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.090, sy - 0.120, 0.030)
        r_wr = (-sx - 0.105, sy - 0.040, 0.140)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent", lower_mat="accent", hand_mat="skin", r_upper=0.056, r_elbow=0.052, r_wrist=0.041, joint_mat="accent_dark")
        b.ellipsoid("gold", (r_sh[0] - 0.012, r_sh[1] - 0.010, 0.0), (0.076, 0.072, 0.086), seg=14, rings=8)
        b.torus("fur", (r_sh[0] - 0.012, r_sh[1] + 0.030, 0.0), 0.065, 0.020, rot=(0, 0, 90), major_seg=14, minor_seg=6)
        b.torus("gold", (r_wr[0], r_wr[1], r_wr[2]), 0.048, 0.013, rot=(48, 0, 12), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.035, gy + 0.60, gz + 0.030)
        b.cylinder_between("gold", (gx, gy - 0.11, gz), tip, 0.024, 0.021, seg=12)
        b.ellipsoid("gold", (gx, gy - 0.125, gz), (0.035, 0.035, 0.035), seg=10, rings=6)
        b.torus("gold", (gx, gy - 0.04, gz), 0.034, 0.011, major_seg=12, minor_seg=6)
        b.torus("gold", (tip[0], tip[1] - 0.12, tip[2]), 0.034, 0.011, major_seg=12, minor_seg=6)
        # scepter head: raven wings cradling a gem
        hx0, hy0, hz0 = tip[0], tip[1], tip[2]
        b.torus("gold_bright", (hx0, hy0 + 0.035, hz0), 0.066, 0.018, rot=(90, 0, 0), major_seg=20, minor_seg=7)
        b.ellipsoid("gem", (hx0, hy0 + 0.035, hz0), (0.055, 0.062, 0.050), seg=16, rings=10)
        b.ellipsoid("gold_bright", (hx0, hy0 + 0.045, hz0 + 0.040), (0.022, 0.028, 0.016), seg=8, rings=5)
        for side in (-1, 1):
            for k in range(3):
                leaf(
                    b,
                    "gold",
                    (hx0 + side * (0.072 + k * 0.026), hy0 + 0.070 + k * 0.028, hz0),
                    (0.090 - k * 0.012, 0.028, 0.015),
                    rot=(0, 0, side * (18 + k * 22)),
                )
        # left arm: hand resting on a furled banner/robe
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.115, sy - 0.120, 0.020)
        l_wr = (sx + 0.060, sy - 0.160, 0.130)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent", lower_mat="accent", hand_mat="skin", r_upper=0.056, r_elbow=0.052, r_wrist=0.041, joint_mat="accent_dark")
        b.ellipsoid("gold", (l_sh[0] + 0.012, l_sh[1] - 0.010, 0.0), (0.076, 0.072, 0.086), seg=14, rings=8)
        b.torus("fur", (l_sh[0] + 0.012, l_sh[1] + 0.030, 0.0), 0.065, 0.020, rot=(0, 0, 90), major_seg=14, minor_seg=6)
        b.torus("gold", (l_wr[0], l_wr[1], l_wr[2]), 0.048, 0.013, rot=(30, 0, -20), major_seg=14, minor_seg=6)

    else:  # healer
        a = _valkyrie_showcase(b, role, "cloth", "cloth_shade", "leather")
        y0, hip, sy, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["head_y"]
        hx, hyr, hz = a["head_r"]

        # cream healer's robe with red apron and gold hem
        b.lathe("cloth", [(0.285, y0 + 0.015), (0.26, y0 + 0.06), (0.215, y0 + 0.19), (0.165, hip - 0.02), (0.14, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "accent", y0 + 0.075, 0.262, 0.022, 0.82)
        mark_trim(b, "gold", y0 + 0.115, 0.245, 0.010, 0.82)
        b.extrude("accent", [(-0.10, 0.36), (0.10, 0.36), (0.115, 0.10), (0.0, 0.0), (-0.115, 0.10)], -0.020, 0.020, center=(0, y0 + 0.145, 0.232), rot=(8, 0, 0))
        # gold healing sigil on apron: circle + cross
        b.torus("gold", (0, y0 + 0.205, 0.265), 0.055, 0.012, rot=(82, 0, 0), major_seg=18, minor_seg=6)
        b.box("gold", (0, y0 + 0.205, 0.270), (0.068, 0.018, 0.014))
        b.box("gold", (0, y0 + 0.205, 0.270), (0.018, 0.090, 0.014))
        b.ellipsoid("gem", (0, y0 + 0.205, 0.282), (0.022, 0.022, 0.016), seg=10, rings=6)
        # light short mantle / cowl
        b.ellipsoid("cloth_shade", (0, sy - 0.020, -0.035), (0.235, 0.100, 0.130), seg=18, rings=9)
        b.torus("accent", (0, sy - 0.055, 0.0), 0.212, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("gold", (0, sy - 0.052, 0.142), (0.046, 0.050, 0.022), seg=12, rings=6)
        # small feathered mantle wings on shoulders (Eir of Valhalla)
        for side in (-1, 1):
            for k in range(3):
                leaf(b, "feather" if k % 2 == 0 else "cloth_shade", (side * (0.195 + k * 0.030), sy - 0.010 + k * 0.028, -0.025), (0.090 - k * 0.012, 0.030, 0.018), rot=(0, 0, side * (-10 + k * 16)))

        from parts import add_human_head

        add_human_head(b, {**s, "head_y": hy, "head_r": a["head_r"]}, skin="skin", hair="hair", hair_style="braids", brow_mat="hair_dark", eye="eye")
        # circlet with small silver/gold wings
        b.torus("gold", (0, hy + hyr * 0.48, 0.020), hx * 0.96, 0.014, major_seg=20, minor_seg=6)
        b.ellipsoid("gem", (0, hy + hyr * 0.47, hz + 0.012), (0.030, 0.034, 0.018), seg=10, rings=6)
        for side in (-1, 1):
            for k in range(2):
                leaf(b, "metal", (side * (hx + 0.035 + k * 0.035), hy + hyr * (0.62 + k * 0.13), 0.015), (0.075 - k * 0.012, 0.024, 0.013), rot=(0, 0, side * (-12 + k * 22)))
            b.ellipsoid("gem", (side * (hx + 0.020), hy - hyr * 0.33, 0.040), (0.018, 0.030, 0.016), seg=8, rings=6)

        # satchel on left hip with glowing vials; strap loops diagonally across chest
        satchel(b, "leather", "leather_light", "gold", center=(0.235, hip + 0.025, 0.055), rot=(4, -18, -6), scale=1.0, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("leather", (-0.105, sy + 0.025, 0.085), (0.19, hip + 0.09, 0.135), 0.022, 0.022, seg=8)
        b.cylinder_between("leather", (-0.105, sy + 0.025, -0.02), (0.20, hip + 0.09, -0.035), 0.022, 0.022, seg=8)
        b.cylinder_between("leather", (0.215, hip + 0.095, 0.11), (0.235, hip + 0.055, 0.085), 0.022, 0.022, seg=8)
        # herb sprigs tucked into satchel
        for k, side in enumerate((-1, 1)):
            b.cylinder_between("wood", (0.20 + side * 0.055, hip + 0.085, 0.070), (0.185 + side * 0.085, hip + 0.175, 0.080), 0.010, 0.007, seg=7)
            leaf(b, "accent_dark", (0.175 + side * 0.095, hip + 0.195, 0.082), (0.045, 0.075, 0.016), rot=(0, 0, side * 32 + 15))
            leaf(b, "accent_dark", (0.205 + side * 0.075, hip + 0.170, 0.082), (0.040, 0.062, 0.014), rot=(0, 0, side * -32))

        # right arm raises glowing red-gold healing flask in front
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.095, sy - 0.125, 0.065)
        r_wr = (-sx - 0.045, sy - 0.105, 0.215)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.058, r_elbow=0.055, r_wrist=0.043, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.010, r_sh[1] - 0.015, 0.0), (0.074, 0.078, 0.080), seg=12, rings=7)
        b.torus("accent", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.042, 0.013, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        potion_bottle(b, "gem", "glow", "glass", "cork", "gold", center=(r_wr[0] + 0.012, r_wr[1] + 0.012, r_wr[2] + 0.055), scale=1.18, rot=(8, 0, -8), style="flask")
        # soft warm glints around flask
        for ox, oy, oz, rr in ((-0.115, 0.145, 0.050, 0.014), (0.095, 0.205, 0.020, 0.011), (0.030, -0.185, 0.025, 0.010)):
            b.ellipsoid("glow", (r_wr[0] + ox, r_wr[1] + oy, r_wr[2] + 0.055 + oz), (rr, rr * 1.2, rr), seg=8, rings=5)

        # left hand rests on satchel buckle
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.105, sy - 0.125, 0.030)
        l_wr = (sx + 0.070, sy - 0.185, 0.115)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="skin", r_upper=0.058, r_elbow=0.055, r_wrist=0.043, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.010, l_sh[1] - 0.015, 0.0), (0.074, 0.078, 0.080), seg=12, rings=7)
        b.torus("accent", (l_wr[0], l_wr[1] + 0.015, l_wr[2] - 0.005), 0.042, 0.013, rot=(36, 0, -22), major_seg=14, minor_seg=6)


# ============================================================================
# DRAKONIS — blue Dragonborn (male, theme-default pending confirmation)
# ============================================================================

DRAKONIS_MATS = [
    ("accent", "#2f6fed", 0.18, 0.44),
    ("accent_dark", "#1b3d99", 0.15, 0.50),
    ("scale", "#3d68cf", 0.12, 0.42),
    ("scale_dark", "#24458f", 0.15, 0.48),
    ("scale_light", "#6c96eb", 0.10, 0.45),
    ("belly", "#a4c6ef", 0.05, 0.58),
    ("horn", "#d9c79c", 0.0, 0.52),
    ("metal", "#8b9bb8", 0.90, 0.28),
    ("metal_dark", "#4c5975", 0.84, 0.36),
    ("gold", "#dfa945", 0.88, 0.26),
    ("gold_bright", "#ffe08a", 0.6, 0.22),
    ("leather", "#4b3528", 0.0, 0.70),
    ("leather_light", "#7c5940", 0.0, 0.66),
    ("cloth", "#eef3fb", 0.0, 0.86),
    ("cloth_shade", "#b9c8e4", 0.0, 0.88),
    ("cloak", "#234dbb", 0.05, 0.72),
    ("cloak_dark", "#142f78", 0.05, 0.76),
    ("wood", "#4c3324", 0.0, 0.76),
    ("parchment", "#f1e3c0", 0.0, 0.82),
    ("gem", "#38d6ff", 0.3, 0.16, "#1cc4ff", 0.9),
    ("glow", "#58e1ff", 0.1, 0.2, "#3ad8ff", 1.8),
    ("flame", "#7aebff", 0.1, 0.2, "#4bd6ff", 1.4),
    ("glass", "#d2ecf7", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
    ("eye", "#0d1a33", 0.0, 0.25),
    ("eye_glow", "#7ff0ff", 0.1, 0.2, "#4fdcff", 2.0),
    ("mouth", "#18305f", 0.0, 0.5),
    ("claw", "#e7d9b7", 0.0, 0.45),
]


def _drakonis_head(b: MiniBuilder, y: float, hr: tuple[float, float, float]) -> None:
    hx, hy, hz = hr
    # skull and long draconic muzzle
    b.ellipsoid("scale", (0, y, 0.012), (hx * 1.04, hy * 0.94, hz * 1.02), seg=20, rings=12)
    b.ellipsoid("scale_light", (0, y - hy * 0.22, hz * 0.92), (hx * 0.68, hy * 0.44, hz * 0.78), seg=16, rings=9)
    b.ellipsoid("scale", (0, y + hy * 0.02, hz * 1.08), (hx * 0.60, hy * 0.36, hz * 0.66), seg=16, rings=9)
    # lower jaw
    b.ellipsoid("scale_dark", (0, y - hy * 0.60, hz * 0.86), (hx * 0.58, hy * 0.22, hz * 0.62), seg=14, rings=8)
    for side in (-1, 1):
        # nostril ridge + dark nostril
        b.ellipsoid("scale_light", (side * hx * 0.30, y - hy * 0.20, hz * 1.53), (hx * 0.16, hy * 0.12, hz * 0.14), seg=10, rings=6)
        b.ellipsoid("eye", (side * hx * 0.30, y - hy * 0.16, hz * 1.64), (hx * 0.085, hy * 0.07, hz * 0.08), seg=8, rings=5)
        # heavy brow ridge
        b.ellipsoid("scale_dark", (side * hx * 0.44, y + hy * 0.28, hz * 0.82), (hx * 0.40, hy * 0.16, hz * 0.34), rot=(0, 0, side * -14), seg=12, rings=7)
        # glowing reptilian eye
        b.ellipsoid("eye_glow", (side * hx * 0.45, y + hy * 0.13, hz * 0.98), (hx * 0.19, hy * 0.12, hz * 0.14), seg=10, rings=6)
        b.ellipsoid("eye", (side * hx * 0.45, y + hy * 0.13, hz * 1.06), (hx * 0.055, hy * 0.10, hz * 0.08), rot=(0, 0, side * 20), seg=8, rings=5)
        # swept-back horns (two per side)
        b.cylinder_between("horn", (side * hx * 0.56, y + hy * 0.70, -hz * 0.06), (side * hx * 0.96, y + hy * 1.22, -hz * 0.62), hx * 0.26, hx * 0.075, seg=10)
        b.ellipsoid("horn", (side * hx * 0.56, y + hy * 0.70, -hz * 0.06), (hx * 0.29,) * 3, seg=10, rings=6)
        b.cylinder_between("horn", (side * hx * 0.72, y + hy * 0.34, -hz * 0.30), (side * hx * 1.02, y + hy * 0.56, -hz * 0.90), hx * 0.17, hx * 0.05, seg=9)
        # cheek frill spikes
        for k in range(2):
            leaf(b, "scale_dark", (side * (hx * 0.94 + k * 0.02), y - hy * (0.10 + k * 0.28), -hz * 0.35), (hx * 0.44, hy * 0.18, hz * 0.22), rot=(0, side * -24, side * (-18 - k * 16)))
        # teeth along jaw
        for k in range(3):
            b.ellipsoid("claw", (side * hx * (0.24 + k * 0.14), y - hy * 0.46, hz * (1.46 - k * 0.14)), (hx * 0.075, hy * 0.14, hz * 0.075), seg=8, rings=5)
    # central crest spikes from brow over the skull to neck
    for k, (yy, zz, sc) in enumerate(((0.72, 0.15, 0.34), (0.86, -0.22, 0.38), (0.56, -0.62, 0.42))):
        b.ellipsoid("horn", (0, y + hy * yy, hz * zz), (hx * 0.17, hy * sc * 0.52, hz * sc), rot=(-24, 0, 0), seg=10, rings=6)


def _drakonis_frame(b: MiniBuilder, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "accent_dark", "gold", radius=0.285)
    spec = dict(
        bulk=1.12, depth=0.84, leg_len=0.35, torso_h=0.33, shoulder_w=0.395,
        hip_r=0.150, waist_r=0.128, chest_r=0.188, shoulder_r=0.155, neck_r=0.074,
        boot_r=0.065, head_r=0.122, tunic_hips=True,
    )
    a = humanoid_frame(b, spec, torso_mat=torso_mat, leg_mat=leg_mat, boot_mat=boot_mat, belt_mat="leather", buckle_mat="gold")
    a["spec"] = spec
    sx = spec["shoulder_w"] * 0.5
    y0, hip, sy = a["y0"], a["hip_y"], a["shoulder_y"]
    # thick dragon tail sweeping behind to the left
    tail_pts = [(0.02, hip + 0.02, -0.11), (0.06, hip - 0.08, -0.25), (0.15, hip - 0.19, -0.35), (0.27, hip - 0.22, -0.37), (0.36, hip - 0.14, -0.30)]
    radii = (0.090, 0.078, 0.060, 0.040, 0.020)
    for i in range(len(tail_pts) - 1):
        b.cylinder_between("scale", tail_pts[i], tail_pts[i + 1], radii[i], radii[i + 1], seg=12)
        b.ellipsoid("scale", tail_pts[i + 1], (radii[i + 1] * 1.05,) * 3, seg=10, rings=6)
        if i < 3:
            b.ellipsoid("belly", (tail_pts[i][0] + 0.01, tail_pts[i][1] - 0.02, tail_pts[i][2] + 0.02), (radii[i] * 0.72, radii[i] * 0.55, radii[i] * 0.95), seg=10, rings=6)
        if i in (1, 2, 3):
            b.ellipsoid("horn", (tail_pts[i][0], tail_pts[i][1] + radii[i] * 0.75, tail_pts[i][2]), (0.020, radii[i] * 0.85, radii[i] * 0.5), seg=8, rings=5)
    b.ellipsoid("horn", (tail_pts[-1][0] + 0.045, tail_pts[-1][1] + 0.035, tail_pts[-1][2] + 0.035), (0.032, 0.075, 0.032), rot=(20, 0, -40), seg=10, rings=6)
    # lighter belly plate on the torso front
    for k in range(3):
        b.ellipsoid("belly", (0, hip + 0.055 + k * 0.078, 0.132 + k * 0.008), (0.082 - k * 0.004, 0.040, 0.030), seg=12, rings=6)
    # dorsal spine ridges down the back
    for k in range(3):
        b.ellipsoid("horn", (0, sy - 0.02 - k * 0.075, -0.145 - k * 0.004), (0.020, 0.045, 0.040), seg=8, rings=5)
    # boot claws
    for side in (-1, 1):
        for off in (-0.028, 0.0, 0.028):
            b.ellipsoid("claw", (side * 0.09 + off, y0 + 0.026, 0.140), (0.015, 0.020, 0.035), rot=(12, 0, 0), seg=8, rings=5)
    _drakonis_head(b, a["head_y"], a["head_r"])
    a["sx"] = sx
    return a


def _drakonis_shoulders(b: MiniBuilder, sx: float, sy: float, mat: str, trim: str, spikes: bool = False) -> None:
    for side in (-1, 1):
        px = side * (sx + 0.012)
        b.ellipsoid(mat, (px, sy + 0.012, 0.0), (0.108, 0.085, 0.118), seg=16, rings=9)
        b.ellipsoid(trim, (px + side * 0.040, sy + 0.036, 0.010), (0.055, 0.048, 0.078), seg=12, rings=7)
        b.torus(trim, (px, sy - 0.025, 0), 0.082, 0.014, rot=(0, 0, 90), major_seg=16, minor_seg=6)
        if spikes:
            b.ellipsoid("horn", (px + side * 0.066, sy + 0.075, -0.020), (0.030, 0.085, 0.040), rot=(0, 0, side * -34), seg=10, rings=6)


def build_drakonis(b: MiniBuilder, role: str) -> None:
    add_materials(b, DRAKONIS_MATS)

    if role == "fighter":
        a = _drakonis_frame(b, "metal", "scale_dark", "metal_dark")
        y0, hip, sy, sx = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"]
        _drakonis_shoulders(b, sx, sy, "metal", "gold", spikes=True)
        # dragon-scale war skirt and gold-trimmed tabard
        b.cape("scale_dark", top_y=hip + 0.04, bottom_y=hip - 0.20, top_half=0.22, bottom_half=0.28, z_top=0.095, z_bottom=0.135, wrap=-0.02, cols=7, rows=5)
        b.cape("scale_dark", top_y=hip + 0.04, bottom_y=hip - 0.20, top_half=0.22, bottom_half=0.28, z_top=-0.095, z_bottom=-0.135, wrap=0.02, cols=7, rows=5)
        b.cape("accent", top_y=hip + 0.05, bottom_y=hip - 0.23, top_half=0.085, bottom_half=0.12, z_top=0.140, z_bottom=0.180, wrap=0.01, cols=5, rows=6, notch=0.035)
        b.ellipsoid("gem", (0, hip - 0.11, 0.158), (0.030, 0.040, 0.020), seg=10, rings=6)
        # scale breastplate plus gold dragon-eye sigil
        b.ellipsoid("metal", (0, hip + 0.235, 0.115), (0.155, 0.115, 0.072), seg=18, rings=10)
        for side in (-1, 1):
            b.torus("gold", (side * 0.055, hip + 0.250, 0.168), 0.044, 0.010, rot=(90, 0, side * -12), major_seg=14, minor_seg=6)
            b.ellipsoid("glow", (side * 0.055, hip + 0.250, 0.178), (0.024, 0.034, 0.014), rot=(0, 0, side * -12), seg=10, rings=6)
        b.ellipsoid("accent", (0, hip + 0.250, 0.188), (0.016, 0.050, 0.016), seg=8, rings=6)

        # right arm and blue-flame broadsword
        r_sh = (-sx - 0.014, sy, 0.0)
        r_el = (-sx - 0.095, sy - 0.115, 0.035)
        r_wr = (-sx - 0.110, sy - 0.005, 0.135)
        arm(b, r_sh, r_el, r_wr, upper_mat="scale", lower_mat="metal", hand_mat="scale_dark", r_upper=0.062, r_elbow=0.055, r_wrist=0.047, joint_mat="metal_dark")
        b.ellipsoid("metal_dark", (r_wr[0], r_wr[1] - 0.005, r_wr[2]), (0.065, 0.070, 0.070), seg=12, rings=7)
        sword(
            b,
            grip=(r_wr[0] - 0.012, r_wr[1] - 0.010, r_wr[2] + 0.012),
            tip=(r_wr[0] - 0.105, r_wr[1] + 0.56, r_wr[2] + 0.050),
            blade_mat="metal_dark", guard_mat="gold", grip_mat="leather", pommel_mat="gem",
            blade_w=0.105, blade_t=0.032, guard_w=0.25, style="flame", glow_mat="flame",
        )

        # left arm and dragon-scale shield
        l_sh = (sx + 0.014, sy, 0.0)
        l_el = (sx + 0.098, sy - 0.110, 0.040)
        l_wr = (sx + 0.075, sy - 0.070, 0.180)
        arm(b, l_sh, l_el, l_wr, upper_mat="scale", lower_mat="metal", hand_mat="scale_dark", r_upper=0.062, r_elbow=0.055, r_wrist=0.047, joint_mat="metal_dark")
        shield(b, center=(sx + 0.090, sy - 0.095, 0.215), radius=0.20, face_mat="scale_dark", rim_mat="gold", boss_mat="gold", accent_mat="accent", shape="round", rot=(0, -14, 0))
        # blue reptilian eye crest on shield
        b.ellipsoid("scale", (sx + 0.090, sy - 0.090, 0.352), (0.070, 0.090, 0.026), rot=(0, 0, 45), seg=14, rings=8)
        b.ellipsoid("glow", (sx + 0.090, sy - 0.090, 0.376), (0.026, 0.095, 0.020), rot=(0, 0, 45), seg=10, rings=6)
        for side in (-1, 1):
            b.ellipsoid("horn", (sx + 0.090 + side * 0.060, sy + 0.030, 0.350), (0.028, 0.075, 0.022), rot=(0, 0, side * 34), seg=8, rings=5)

    elif role == "wise":
        a = _drakonis_frame(b, "accent_dark", "accent_dark", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # long blue scholar robe with gold rune bands and dragon-scale stole
        b.lathe("accent_dark", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.175, hip - 0.02), (0.152, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "gold", y0 + 0.075, 0.282, 0.016, 0.82)
        mark_trim(b, "accent", y0 + 0.115, 0.265, 0.022, 0.82)
        b.cape("scale", top_y=hip + 0.13, bottom_y=hip - 0.22, top_half=0.100, bottom_half=0.125, z_top=0.145, z_bottom=0.185, wrap=-0.01, cols=6, rows=6, notch=0.02)
        for k in range(4):
            yy = hip - 0.15 + k * 0.078
            b.ellipsoid("gold", (0, yy, 0.170 + (k - 1.5) * 0.004), (0.024, 0.028, 0.018), rot=(0, 0, 45), seg=8, rings=5)
        b.ellipsoid("accent", (0, sy - 0.015, -0.040), (0.255, 0.110, 0.145), seg=18, rings=9)
        for side in (-1, 1):
            for k in range(2):
                b.ellipsoid("scale", (side * (0.14 + k * 0.055), sy + 0.010 - k * 0.035, 0.065), (0.075 - k * 0.012, 0.036, 0.080), rot=(0, 0, side * (20 + k * 14)), seg=12, rings=7)
        # crystal lens pendant hanging at the chest
        b.torus("gold", (0, hip + 0.230, 0.168), 0.060, 0.014, rot=(84, 0, 0), major_seg=18, minor_seg=7)
        b.ellipsoid("glow", (0, hip + 0.230, 0.170), (0.046, 0.046, 0.018), seg=14, rings=8)
        b.torus("metal", (0, hip + 0.230, 0.176), 0.036, 0.008, rot=(84, 0, 0), major_seg=16, minor_seg=6)
        b.cylinder_between("gold", (0, hip + 0.300, 0.130), (0, hip + 0.300, 0.130), 0.012, 0.012, seg=6)
        b.torus("gold", (0, (hip + 0.31 + sy) * 0.5, 0.115), 0.095, 0.010, rot=(68, 0, 0), major_seg=18, minor_seg=6)

        # scholar's monocle / reading lens on right eye
        b.torus("gold", (-hr[0] * 0.45, hy + hr[1] * 0.12, hr[2] * 1.24), 0.040, 0.010, rot=(84, 0, 0), major_seg=16, minor_seg=6)
        b.ellipsoid("glass", (-hr[0] * 0.45, hy + hr[1] * 0.12, hr[2] * 1.23), (0.032, 0.032, 0.010), seg=12, rings=6)
        # small scholar's cap between the horns
        b.ellipsoid("accent", (0, hy + hr[1] * 0.64, -0.010), (hr[0] * 0.82, hr[1] * 0.38, hr[2] * 0.78), seg=16, rings=8)
        b.torus("gold", (0, hy + hr[1] * 0.34, -0.005), hr[0] * 0.84, 0.012, major_seg=18, minor_seg=6)
        b.ellipsoid("gem", (0, hy + hr[1] * 0.36, hr[2] * 0.74), (0.030, 0.034, 0.018), seg=10, rings=6)

        # right arm with crystal-tipped quill
        r_sh = (-sx - 0.014, sy, 0.0)
        r_el = (-sx - 0.098, sy - 0.120, 0.050)
        r_wr = (-sx - 0.105, sy - 0.030, 0.175)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="accent_dark")
        b.ellipsoid("accent_dark", (r_sh[0] - 0.014, r_sh[1] - 0.020, 0.0), (0.088, 0.088, 0.090), seg=14, rings=8)
        b.torus("gold", (r_sh[0] - 0.014, r_sh[1] - 0.040, 0.045), 0.060, 0.010, rot=(0, 0, 0), major_seg=14, minor_seg=6)
        quill(b, "flame", "metal", grip=(r_wr[0] - 0.006, r_wr[1] - 0.012, r_wr[2] + 0.018), tip=(r_wr[0] - 0.070, r_wr[1] + 0.28, r_wr[2] + 0.080), size=1.10)
        b.ellipsoid("gem", (r_wr[0] - 0.004, r_wr[1] + 0.020, r_wr[2] + 0.025), (0.018, 0.034, 0.016), seg=8, rings=5)
        # scroll case at the hip on a belt strap
        b.cylinder_between("wood", (0.215, hip + 0.055, 0.030), (0.290, hip - 0.115, 0.070), 0.050, 0.050, seg=12)
        b.cylinder_between("gold", (0.280, hip - 0.095, 0.066), (0.300, hip - 0.130, 0.073), 0.055, 0.055, seg=12)
        b.cylinder_between("parchment", (0.220, hip + 0.050, 0.032), (0.238, hip + 0.020, 0.038), 0.040, 0.040, seg=12)

        # left arm holding ancient dragon tome
        l_sh = (sx + 0.014, sy, 0.0)
        l_el = (sx + 0.090, sy - 0.130, 0.060)
        l_wr = (sx + 0.050, sy - 0.110, 0.220)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="accent_dark")
        b.ellipsoid("accent_dark", (l_sh[0] + 0.014, l_sh[1] - 0.020, 0.0), (0.088, 0.088, 0.090), seg=14, rings=8)
        b.torus("gold", (l_sh[0] + 0.014, l_sh[1] - 0.040, 0.045), 0.060, 0.010, major_seg=14, minor_seg=6)
        tome(b, center=(0.035, sy - 0.115, 0.305), cover_mat="accent_dark", page_mat="parchment", metal_mat="gold", gem_mat="gem", rot=(-12, -10, -7), width=0.275, height=0.335, thick=0.090, open_cover=True)

    elif role == "ruler":
        a = _drakonis_frame(b, "scale_dark", "cloak_dark", "gold")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # royal blue dragon-king gown, gold pectoral and lightning-crystal scepter
        b.lathe("cloak_dark", [(0.32, y0 + 0.015), (0.295, y0 + 0.06), (0.240, y0 + 0.20), (0.185, hip - 0.03), (0.155, hip + 0.035)], seg=24, scale_xz=(1.0, 0.84), cap_bottom=True)
        mark_trim(b, "gold", y0 + 0.075, 0.290, 0.018, 0.84)
        mark_trim(b, "gold_bright", y0 + 0.125, 0.270, 0.010, 0.84)
        b.lathe("scale_light", [(0.130, y0 + 0.025), (0.100, y0 + 0.20), (0.075, y0 + 0.36), (0.060, hip - 0.005)], seg=16, center=(0, 0, 0.230), rot=(-5, 0, 0), scale_xz=(0.55, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.12 + k * 0.085
            zz = 0.270 - k * 0.018
            b.ellipsoid("gem", (0, yy, zz + 0.025), (0.026, 0.032, 0.018), seg=10, rings=6)
            b.torus("gold", (0, yy, zz + 0.018), 0.033, 0.008, rot=(90, 0, 0), major_seg=12, minor_seg=5)
        # heavy scale mantle + royal mantle cape
        b.ellipsoid("scale_dark", (0, sy - 0.010, -0.030), (0.280, 0.112, 0.150), seg=20, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("scale", (side * (0.13 + k * 0.050), sy + 0.022 - k * 0.022, 0.070 + k * 0.010), (0.082 - k * 0.008, 0.040, 0.086), rot=(0, 0, side * (14 + k * 8)), seg=12, rings=7)
                b.ellipsoid("gold", (side * (0.13 + k * 0.050), sy + 0.012 - k * 0.022, 0.152), (0.016, 0.020, 0.012), seg=8, rings=5)
        b.cape("cloak", top_y=sy + 0.015, bottom_y=y0 + 0.11, top_half=0.245, bottom_half=0.34, z_top=-0.10, z_bottom=-0.245, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("scale_dark", top_y=sy + 0.015, bottom_y=sy - 0.10, top_half=0.26, bottom_half=0.29, z_top=-0.105, z_bottom=-0.165, wrap=0.065, cols=7, rows=4)
        # pectoral collar with glowing crystal
        b.torus("gold", (0, hip + 0.275, 0.095), 0.125, 0.020, rot=(66, 0, 0), major_seg=22, minor_seg=8)
        b.torus("gold", (0, hip + 0.245, 0.105), 0.090, 0.012, rot=(74, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("gem", (0, hip + 0.200, 0.188), (0.042, 0.050, 0.030), seg=12, rings=8)
        b.torus("gold_bright", (0, hip + 0.200, 0.178), 0.050, 0.010, rot=(90, 0, 0), major_seg=16, minor_seg=6)

        # royal crown set between swept horns
        crown(b, "gold", "gem", y=hy + hr[1] * 0.66, x_scale=1.0, z_scale=0.98, band_radius=hr[0] * 0.92, spikes=8, tall=0.105, crystal_style=True)
        for side in (-1, 1):
            b.ellipsoid("gem", (side * (hr[0] + 0.018), hy - hr[1] * 0.40, 0.045), (0.022, 0.036, 0.020), seg=8, rings=6)

        # right arm + royal scepter with lightning crystal
        r_sh = (-sx - 0.014, sy, 0.0)
        r_el = (-sx - 0.100, sy - 0.125, 0.030)
        r_wr = (-sx - 0.112, sy - 0.035, 0.150)
        arm(b, r_sh, r_el, r_wr, upper_mat="scale_dark", lower_mat="scale_dark", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="gold")
        b.ellipsoid("gold", (r_sh[0] - 0.012, r_sh[1] - 0.010, 0.0), (0.094, 0.080, 0.102), seg=14, rings=8)
        b.ellipsoid("gem", (r_sh[0] - 0.016, r_sh[1] + 0.040, 0.02), (0.034, 0.040, 0.036), seg=10, rings=6)
        b.torus("gold", (r_wr[0], r_wr[1], r_wr[2]), 0.050, 0.014, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.040, gy + 0.60, gz + 0.030)
        b.cylinder_between("gold", (gx, gy - 0.11, gz), tip, 0.025, 0.022, seg=12)
        b.ellipsoid("gold", (gx, gy - 0.126, gz), (0.038, 0.038, 0.038), seg=10, rings=6)
        for k in range(3):
            b.torus("gem", (gx + (tip[0] - gx) * (0.32 + k * 0.18), gy + (tip[1] - gy) * (0.32 + k * 0.18), gz + (tip[2] - gz) * (0.32 + k * 0.18)), 0.033, 0.011, major_seg=12, minor_seg=6)
        hx0, hy0, hz0 = tip[0], tip[1], tip[2]
        # lightning-crystal head: central crystal shard flanked by claw-like gold prongs
        b.lathe("gem", [(0.0, -0.085), (0.060, -0.030), (0.072, 0.020), (0.042, 0.060), (0.0, 0.135)], center=(hx0, hy0 + 0.055, hz0), seg=6, smooth=False)
        b.ellipsoid("glow", (hx0, hy0 + 0.060, hz0 + 0.020), (0.038, 0.052, 0.030), seg=8, rings=5)
        b.torus("gold_bright", (hx0, hy0 - 0.010, hz0), 0.078, 0.018, rot=(90, 0, 0), major_seg=20, minor_seg=7)
        for side in (-1, 1):
            b.cylinder_between("gold", (hx0 + side * 0.070, hy0 - 0.010, hz0), (hx0 + side * 0.095, hy0 + 0.150, hz0), 0.022, 0.010, seg=8)
            b.ellipsoid("gold_bright", (hx0 + side * 0.060, hy0 + 0.085, hz0), (0.020, 0.050, 0.020), rot=(0, 0, side * -24), seg=8, rings=5)

        # left arm: fist at hip
        l_sh = (sx + 0.014, sy, 0.0)
        l_el = (sx + 0.118, sy - 0.125, 0.020)
        l_wr = (sx + 0.068, sy - 0.165, 0.135)
        arm(b, l_sh, l_el, l_wr, upper_mat="scale_dark", lower_mat="scale_dark", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="gold")
        b.ellipsoid("gold", (l_sh[0] + 0.012, l_sh[1] - 0.010, 0.0), (0.094, 0.080, 0.102), seg=14, rings=8)
        b.ellipsoid("gem", (l_sh[0] + 0.016, l_sh[1] + 0.040, 0.02), (0.034, 0.040, 0.036), seg=10, rings=6)
        b.torus("gold", (l_wr[0], l_wr[1], l_wr[2]), 0.050, 0.014, rot=(32, 0, -22), major_seg=14, minor_seg=6)

    else:  # healer
        a = _drakonis_frame(b, "cloth", "cloth_shade", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # pale blue-and-white healer's robes with blue apron
        b.lathe("cloth", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.172, hip - 0.02), (0.150, hip + 0.03)], seg=22, scale_xz=(1.0, 0.83), cap_bottom=True)
        mark_trim(b, "accent", y0 + 0.075, 0.275, 0.022, 0.83)
        mark_trim(b, "gold", y0 + 0.115, 0.258, 0.010, 0.83)
        b.cape("accent", top_y=hip + 0.13, bottom_y=hip - 0.21, top_half=0.092, bottom_half=0.115, z_top=0.145, z_bottom=0.185, wrap=-0.01, cols=6, rows=6, notch=0.02)
        b.torus("gold", (0, hip - 0.11, 0.175), 0.052, 0.012, rot=(84, 0, 0), major_seg=18, minor_seg=6)
        b.box("gold", (0, hip - 0.11, 0.180), (0.062, 0.016, 0.016))
        b.box("gold", (0, hip - 0.11, 0.180), (0.016, 0.082, 0.016))
        b.ellipsoid("gem", (0, hip - 0.11, 0.192), (0.024, 0.024, 0.016), seg=10, rings=6)
        # pale mantle with scale shoulder trim
        b.ellipsoid("cloth_shade", (0, sy - 0.020, -0.035), (0.270, 0.102, 0.140), seg=18, rings=9)
        for side in (-1, 1):
            for k in range(2):
                b.ellipsoid("scale_light", (side * (0.15 + k * 0.045), sy + 0.015 - k * 0.035, 0.070), (0.078 - k * 0.012, 0.035, 0.080), rot=(0, 0, side * (16 + k * 16)), seg=12, rings=7)
        b.torus("accent", (0, sy - 0.055, 0.0), 0.245, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("gem", (0, sy - 0.052, 0.150), (0.046, 0.050, 0.022), seg=12, rings=6)
        # healer's crystal headband
        b.torus("gold", (0, hy + hr[1] * 0.42, 0.010), hr[0] * 0.98, 0.014, major_seg=20, minor_seg=6)
        b.ellipsoid("gem", (0, hy + hr[1] * 0.43, hr[2] * 1.10), (0.030, 0.044, 0.020), seg=10, rings=6)
        for side in (-1, 1):
            b.ellipsoid("gem", (side * (hr[0] + 0.020), hy - hr[1] * 0.40, 0.045), (0.020, 0.034, 0.018), seg=8, rings=6)
        # medicine satchel with glowing cyan vials
        satchel(b, "leather", "leather_light", "gold", center=(0.250, hip + 0.025, 0.060), rot=(4, -18, -6), scale=1.0, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("leather", (-0.115, sy + 0.030, 0.090), (0.20, hip + 0.095, 0.145), 0.024, 0.024, seg=8)
        b.cylinder_between("leather", (-0.115, sy + 0.030, -0.020), (0.21, hip + 0.095, -0.035), 0.024, 0.024, seg=8)
        b.cylinder_between("leather", (0.225, hip + 0.100, 0.120), (0.248, hip + 0.055, 0.088), 0.024, 0.024, seg=8)

        # right arm holds a large glowing cyan flask
        r_sh = (-sx - 0.014, sy, 0.0)
        r_el = (-sx - 0.100, sy - 0.125, 0.070)
        r_wr = (-sx - 0.050, sy - 0.110, 0.220)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.012, r_sh[1] - 0.016, 0.0), (0.088, 0.084, 0.090), seg=14, rings=8)
        b.torus("accent", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.046, 0.014, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        potion_bottle(b, "gem", "glow", "glass", "cork", "gold", center=(r_wr[0] + 0.014, r_wr[1] + 0.010, r_wr[2] + 0.050), scale=1.05, rot=(6, 0, -8), style="flask")
        for ox, oy, oz, rr in ((-0.112, 0.150, 0.040, 0.014), (0.095, 0.200, 0.015, 0.011), (0.030, -0.180, 0.022, 0.010)):
            b.ellipsoid("glow", (r_wr[0] + ox, r_wr[1] + oy, r_wr[2] + 0.050 + oz), (rr, rr * 1.2, rr), seg=8, rings=5)

        # left hand rests near the satchel
        l_sh = (sx + 0.014, sy, 0.0)
        l_el = (sx + 0.110, sy - 0.125, 0.030)
        l_wr = (sx + 0.080, sy - 0.180, 0.125)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="scale", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.012, l_sh[1] - 0.016, 0.0), (0.088, 0.084, 0.090), seg=14, rings=8)
        b.torus("accent", (l_wr[0], l_wr[1] + 0.012, l_wr[2] - 0.005), 0.046, 0.014, rot=(34, 0, -22), major_seg=14, minor_seg=6)


# ============================================================================
# NORTHWOLF — green wolf-kin (male, specified by brief)
# ============================================================================

NORTHWOLF_MATS = [
    ("accent", "#2e9e5b", 0.12, 0.52),
    ("accent_dark", "#1b6c3e", 0.10, 0.58),
    ("accent_light", "#63c98a", 0.08, 0.55),
    ("fur", "#77808c", 0.0, 0.84),
    ("fur_dark", "#474e59", 0.0, 0.86),
    ("fur_light", "#b7bdc6", 0.0, 0.86),
    ("leather", "#5b3a29", 0.0, 0.68),
    ("leather_light", "#8b5e3c", 0.0, 0.66),
    ("metal", "#a3adb9", 0.88, 0.28),
    ("metal_dark", "#56606c", 0.82, 0.38),
    ("bronze", "#b9783e", 0.86, 0.30),
    ("gold", "#d9a441", 0.86, 0.28),
    ("skin", "#d8a67e", 0.0, 0.62),
    ("eye", "#2a1c10", 0.0, 0.25),
    ("eye_glow", "#ffbe55", 0.1, 0.2, "#ffa52e", 1.5),
    ("nose", "#1e1a1c", 0.0, 0.34),
    ("mouth", "#3b2220", 0.0, 0.55),
    ("tooth", "#f4eedf", 0.0, 0.45),
    ("cloth", "#e4d9c2", 0.0, 0.86),
    ("cloth_shade", "#b8aa8e", 0.0, 0.88),
    ("cloak", "#2f7a50", 0.05, 0.76),
    ("cloak_dark", "#1d5236", 0.05, 0.78),
    ("wood", "#563724", 0.0, 0.74),
    ("parchment", "#f0e1bd", 0.0, 0.82),
    ("bone", "#e2d8bf", 0.0, 0.56),
    ("gem", "#5fe88a", 0.25, 0.18, "#3be57a", 0.9),
    ("glow", "#8bffa8", 0.1, 0.2, "#5cff8a", 1.7),
    ("glass", "#d8efdf", 0.1, 0.08, None, 0.0, False, 0.30),
    ("cork", "#b8895a", 0.0, 0.8),
]


def _northwolf_head(b: MiniBuilder, y: float, hr: tuple[float, float, float], *, circlet: str | None = None) -> None:
    hx, hy, hz = hr
    # skull + long wolf muzzle
    b.ellipsoid("fur", (0, y + hy * 0.05, 0.010), (hx * 1.02, hy * 0.95, hz * 1.02), seg=20, rings=12)
    b.ellipsoid("fur", (0, y - hy * 0.24, hz * 1.02), (hx * 0.64, hy * 0.46, hz * 0.80), seg=16, rings=9)
    b.ellipsoid("fur_light", (0, y - hy * 0.46, hz * 1.20), (hx * 0.46, hy * 0.28, hz * 0.56), seg=14, rings=8)
    b.ellipsoid("nose", (0, y - hy * 0.22, hz * 1.76), (hx * 0.25, hy * 0.20, hz * 0.22), seg=12, rings=7)
    # lower jaw
    b.ellipsoid("fur_dark", (0, y - hy * 0.66, hz * 0.92), (hx * 0.48, hy * 0.24, hz * 0.68), seg=14, rings=8)
    b.box("mouth", (0, y - hy * 0.53, hz * 1.25), (hx * 0.56, hy * 0.06, hz * 0.42))
    for side in (-1, 1):
        # amber eyes with dark socket rim
        b.ellipsoid("fur_dark", (side * hx * 0.46, y + hy * 0.22, hz * 0.88), (hx * 0.34, hy * 0.20, hz * 0.24), rot=(0, 0, side * -16), seg=12, rings=7)
        b.ellipsoid("eye_glow", (side * hx * 0.46, y + hy * 0.20, hz * 0.98), (hx * 0.22, hy * 0.13, hz * 0.15), rot=(0, 0, side * -16), seg=12, rings=7)
        b.ellipsoid("eye", (side * hx * 0.46, y + hy * 0.20, hz * 1.07), (hx * 0.095, hy * 0.105, hz * 0.08), seg=8, rings=5)
        # fangs
        b.ellipsoid("tooth", (side * hx * 0.30, y - hy * 0.44, hz * 1.38), (hx * 0.085, hy * 0.22, hz * 0.095), seg=8, rings=5)
        b.ellipsoid("tooth", (side * hx * 0.24, y - hy * 0.64, hz * 1.22), (hx * 0.070, hy * 0.16, hz * 0.085), seg=8, rings=5)
        # tall pointed ears with inner ear
        b.ellipsoid("fur_dark", (side * hx * 0.66, y + hy * 1.08, -hz * 0.08), (hx * 0.34, hy * 0.62, hz * 0.30), rot=(-6, 0, side * -18), seg=14, rings=8)
        b.ellipsoid("leather_light", (side * hx * 0.65, y + hy * 1.04, hz * 0.05), (hx * 0.20, hy * 0.42, hz * 0.18), rot=(-6, 0, side * -18), seg=12, rings=7)
        # cheek fur ruff
        for k in range(2):
            leaf(b, "fur_light" if k == 0 else "fur", (side * (hx * 0.92 + k * 0.030), y - hy * (0.10 + k * 0.28), -hz * 0.14), (hx * 0.58, hy * 0.26, hz * 0.36), rot=(0, side * -10, side * (-22 - k * 14)))
    # brow ridge
    b.ellipsoid("fur_dark", (0, y + hy * 0.40, hz * 0.74), (hx * 0.82, hy * 0.15, hz * 0.34), seg=14, rings=7)
    # forehead fur blaze
    b.ellipsoid("fur_light", (0, y + hy * 0.60, hz * 0.62), (hx * 0.30, hy * 0.28, hz * 0.34), rot=(-22, 0, 0), seg=12, rings=6)
    if circlet:
        b.torus(circlet, (0, y + hy * 0.52, 0.0), hx * 0.98, 0.016, major_seg=20, minor_seg=7)
        b.ellipsoid("gem", (0, y + hy * 0.53, hz * 0.98), (0.030, 0.036, 0.020), seg=10, rings=6)


def _northwolf_frame(b: MiniBuilder, torso_mat: str, leg_mat: str, boot_mat: str) -> dict:
    pedestal(b, "accent", "accent_dark", "bronze", radius=0.285)
    spec = dict(
        bulk=1.10, depth=0.83, leg_len=0.35, torso_h=0.33, shoulder_w=0.39,
        hip_r=0.148, waist_r=0.128, chest_r=0.184, shoulder_r=0.152, neck_r=0.074,
        boot_r=0.064, head_r=0.122, neck_mat="fur",
    )
    a = humanoid_frame(b, spec, torso_mat=torso_mat, leg_mat=leg_mat, boot_mat=boot_mat, belt_mat="leather", buckle_mat="bronze")
    a["spec"] = spec
    a["sx"] = spec["shoulder_w"] * 0.5
    y0, hip, sy = a["y0"], a["hip_y"], a["shoulder_y"]
    # fur collar/mane around the neck and shoulders
    b.ellipsoid("fur", (0, a["neck_y"] - 0.020, -0.045), (0.230, 0.100, 0.135), seg=18, rings=9)
    for side in (-1, 1):
        for k in range(3):
            b.ellipsoid("fur" if k % 2 == 0 else "fur_light", (side * (0.115 + k * 0.052), a["neck_y"] - 0.020 - k * 0.010, 0.055 + k * 0.004), (0.070 - k * 0.007, 0.060, 0.078), seg=12, rings=7)
    # big bushy tail curling to the right behind the body
    tail_pts = [(-0.03, hip + 0.00, -0.10), (-0.10, hip - 0.06, -0.24), (-0.20, hip - 0.13, -0.34), (-0.31, hip - 0.10, -0.34), (-0.39, hip - 0.01, -0.27)]
    radii = (0.085, 0.098, 0.105, 0.090, 0.028)
    for i in range(len(tail_pts) - 1):
        b.cylinder_between("fur" if i < 3 else "fur_light", tail_pts[i], tail_pts[i + 1], radii[i], radii[i + 1], seg=12)
        b.ellipsoid("fur" if i < 3 else "fur_light", tail_pts[i + 1], (radii[i + 1] * 1.10,) * 3, seg=12, rings=7)
    b.ellipsoid("accent", (tail_pts[-1][0] - 0.035, tail_pts[-1][1] + 0.020, tail_pts[-1][2] + 0.020), (0.045, 0.075, 0.045), rot=(0, 0, 28), seg=10, rings=6)
    # clawed toes
    for side in (-1, 1):
        for off in (-0.028, 0.0, 0.028):
            b.ellipsoid("tooth", (side * 0.085 + off, y0 + 0.024, 0.142), (0.013, 0.017, 0.030), seg=8, rings=5)
    _northwolf_head(b, a["head_y"], a["head_r"])
    return a


def build_northwolf(b: MiniBuilder, role: str) -> None:
    add_materials(b, NORTHWOLF_MATS)

    if role == "fighter":
        a = _northwolf_frame(b, "metal", "fur_dark", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # fur-and-leather war skirt, bronze-studded tassets
        b.cape("accent_dark", top_y=hip + 0.045, bottom_y=hip - 0.21, top_half=0.22, bottom_half=0.285, z_top=0.095, z_bottom=0.135, wrap=-0.02, cols=7, rows=5, notch=0.035)
        b.cape("accent_dark", top_y=hip + 0.045, bottom_y=hip - 0.21, top_half=0.22, bottom_half=0.285, z_top=-0.095, z_bottom=-0.135, wrap=0.02, cols=7, rows=5)
        b.cape("accent", top_y=hip + 0.05, bottom_y=hip - 0.23, top_half=0.080, bottom_half=0.115, z_top=0.140, z_bottom=0.180, wrap=0.01, cols=5, rows=6, notch=0.03)
        b.torus("bronze", (0, hip - 0.095, 0.172), 0.042, 0.011, rot=(84, 0, 0), major_seg=14, minor_seg=6)
        # bronze-trimmed green scale/plate cuirass
        b.ellipsoid("metal", (0, hip + 0.235, 0.115), (0.155, 0.115, 0.072), seg=18, rings=10)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("accent", (side * (0.060 + k * 0.025), hip + 0.285 - k * 0.060, 0.170 - k * 0.007), (0.050, 0.032, 0.026), rot=(0, 0, side * 20), seg=10, rings=6)
                b.ellipsoid("bronze", (side * (0.060 + k * 0.025), hip + 0.285 - k * 0.060, 0.186 - k * 0.007), (0.019, 0.019, 0.014), seg=8, rings=5)
        b.ellipsoid("bronze", (0, hip + 0.250, 0.188), (0.036, 0.042, 0.022), seg=10, rings=6)
        # leather baldric strap
        b.cylinder_between("leather", (-0.12, sy + 0.01, 0.128), (0.12, hip + 0.08, 0.142), 0.030, 0.030, seg=8)
        # pauldrons: dark fur over bronze-capped metal
        for side in (-1, 1):
            px = side * (sx + 0.018)
            b.ellipsoid("fur_dark", (px, sy + 0.035, -0.010), (0.118, 0.085, 0.125), seg=16, rings=9)
            b.ellipsoid("metal", (px + side * 0.020, sy + 0.055, 0.010), (0.088, 0.062, 0.105), seg=16, rings=8)
            b.ellipsoid("bronze", (px + side * 0.045, sy + 0.088, 0.020), (0.045, 0.045, 0.060), seg=10, rings=6)
            b.torus("bronze", (px, sy - 0.012, 0), 0.078, 0.014, rot=(0, 0, 90), major_seg=16, minor_seg=6)
        # heavy fur cloak clasped with a wolf fang
        b.cape("cloak", top_y=sy + 0.020, bottom_y=y0 + 0.11, top_half=0.235, bottom_half=0.33, z_top=-0.10, z_bottom=-0.238, wrap=0.08, cols=8, rows=8, notch=0.045)
        b.cape("fur_dark", top_y=sy + 0.020, bottom_y=sy - 0.11, top_half=0.250, bottom_half=0.295, z_top=-0.105, z_bottom=-0.172, wrap=0.06, cols=7, rows=4)
        _northwolf_head(b, hy, hr, circlet="bronze")

        # right arm wields broadsword upright
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.095, sy - 0.115, 0.035)
        r_wr = (-sx - 0.105, sy - 0.010, 0.135)
        arm(b, r_sh, r_el, r_wr, upper_mat="fur_dark", lower_mat="metal", hand_mat="fur", r_upper=0.062, r_elbow=0.055, r_wrist=0.047, joint_mat="metal_dark")
        b.ellipsoid("bronze", (r_wr[0], r_wr[1] - 0.005, r_wr[2]), (0.062, 0.068, 0.068), seg=12, rings=7)
        sword(
            b, grip=(r_wr[0] - 0.010, r_wr[1] - 0.010, r_wr[2] + 0.010), tip=(r_wr[0] - 0.105, r_wr[1] + 0.57, r_wr[2] + 0.055),
            blade_mat="metal", guard_mat="bronze", grip_mat="leather", pommel_mat="fur_light",
            blade_w=0.115, blade_t=0.034, guard_w=0.25, style="broad", glow_mat="metal",
        )
        # round shield with raised wolf-head crest
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.098, sy - 0.108, 0.040)
        l_wr = (sx + 0.075, sy - 0.070, 0.175)
        arm(b, l_sh, l_el, l_wr, upper_mat="fur_dark", lower_mat="metal", hand_mat="fur", r_upper=0.062, r_elbow=0.055, r_wrist=0.047, joint_mat="metal_dark")
        shield(b, center=(sx + 0.095, sy - 0.095, 0.212), radius=0.198, face_mat="accent_dark", rim_mat="bronze", boss_mat="metal_dark", accent_mat="accent", shape="round", rot=(0, -14, 0))
        # wolf-head crest on shield face
        cx, cy, cz = sx + 0.095, sy - 0.095, 0.352
        b.ellipsoid("fur_light", (cx, cy + 0.025, cz), (0.060, 0.065, 0.030), seg=14, rings=8)
        b.ellipsoid("fur_light", (cx, cy - 0.030, cz + 0.012), (0.036, 0.055, 0.032), seg=12, rings=7)
        b.ellipsoid("nose", (cx, cy - 0.078, cz + 0.022), (0.020, 0.018, 0.018), seg=8, rings=5)
        for side in (-1, 1):
            b.ellipsoid("fur_light", (cx + side * 0.038, cy + 0.082, cz), (0.022, 0.055, 0.024), rot=(0, 0, side * -16), seg=10, rings=6)
            b.ellipsoid("eye_glow", (cx + side * 0.024, cy + 0.010, cz + 0.028), (0.012, 0.014, 0.010), seg=8, rings=5)

    elif role == "wise":
        a = _northwolf_frame(b, "accent_dark", "leather", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # long moss-green rune-sage robe with bone-trimmed panels
        b.lathe("accent_dark", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.175, hip - 0.02), (0.150, hip + 0.03)], seg=22, scale_xz=(1.0, 0.82), cap_bottom=True)
        mark_trim(b, "bone", y0 + 0.075, 0.282, 0.016, 0.82)
        mark_trim(b, "accent", y0 + 0.118, 0.265, 0.022, 0.82)
        b.cape("cloak_dark", top_y=hip + 0.13, bottom_y=hip - 0.22, top_half=0.100, bottom_half=0.125, z_top=0.145, z_bottom=0.185, wrap=-0.01, cols=6, rows=6, notch=0.025)
        for k in range(4):
            yy = hip - 0.15 + k * 0.078
            b.ellipsoid("bone", (0, yy, 0.170 + (k - 1.5) * 0.004), (0.024, 0.032, 0.018), rot=(0, 0, 45 if k % 2 == 0 else -45), seg=8, rings=5)
        # rune-sage shoulder mantle with grass-green edging
        b.torus("accent", (0, sy - 0.050, 0.0), 0.232, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        # bone talisman necklace
        b.torus("leather", (0, hip + 0.300, 0.120), 0.090, 0.010, rot=(68, 0, 0), major_seg=18, minor_seg=6)
        for i, ox in enumerate((-0.075, -0.040, 0.0, 0.040, 0.075)):
            b.ellipsoid("bone", (ox, hip + 0.238 - abs(ox) * 0.48, 0.168), (0.014, 0.034, 0.014), rot=(0, 0, ox * 280), seg=8, rings=5)
            b.ellipsoid("tooth", (ox, hip + 0.212 - abs(ox) * 0.48, 0.170), (0.008, 0.024, 0.008), rot=(0, 0, ox * 280), seg=8, rings=5)
        # herb pouch on right hip and bone scroll case on left
        b.lathe("leather", [(0.055, 0.0), (0.072, 0.035), (0.070, 0.085), (0.038, 0.118)], center=(-0.215, hip - 0.085, 0.055), seg=14, cap_bottom=True, cap_top=True)
        b.torus("bone", (-0.215, hip + 0.025, 0.055), 0.038, 0.010, major_seg=14, minor_seg=6)
        for k, side in enumerate((-1, 1)):
            b.cylinder_between("accent", (-0.20 + side * 0.020, hip + 0.020, 0.060), (-0.19 + side * 0.055, hip + 0.100, 0.070), 0.012, 0.007, seg=7)
            leaf(b, "accent_light", (-0.18 + side * 0.065, hip + 0.120, 0.074), (0.040, 0.065, 0.016), rot=(0, 0, side * 28))
        b.cylinder_between("wood", (0.220, hip + 0.045, 0.010), (0.275, hip - 0.115, 0.050), 0.040, 0.040, seg=12)
        b.cylinder_between("bone", (0.268, hip - 0.100, 0.046), (0.280, hip - 0.120, 0.053), 0.046, 0.046, seg=12)
        # feathered sage headdress between wolf ears
        for side in (-1, 1):
            for k in range(2):
                leaf(b, "fur_light" if k == 0 else "accent", (side * (hr[0] * 0.88 + 0.036), hy + hr[1] * (0.98 + k * 0.20), -0.045), (0.062 - k * 0.010, 0.120 - k * 0.020, 0.020), rot=(-8, 0, side * (-24 + k * 20)))
            b.torus("bone", (side * hr[0] * 0.66, hy + hr[1] * 0.88, -hr[2] * 0.06), 0.034, 0.010, rot=(0, 0, side * -18), major_seg=12, minor_seg=5)

        # right arm with bone-and-feather quill
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.100, sy - 0.122, 0.050)
        r_wr = (-sx - 0.108, sy - 0.030, 0.175)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="leather")
        b.ellipsoid("fur", (r_sh[0] - 0.012, r_sh[1] - 0.006, 0.0), (0.092, 0.084, 0.098), seg=14, rings=8)
        b.torus("bronze", (r_wr[0], r_wr[1] - 0.010, r_wr[2]), 0.044, 0.012, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        quill(b, "fur_light", "bone", grip=(r_wr[0] - 0.006, r_wr[1] - 0.012, r_wr[2] + 0.018), tip=(r_wr[0] - 0.075, r_wr[1] + 0.28, r_wr[2] + 0.080), size=1.10)
        b.ellipsoid("accent", (r_wr[0] - 0.068, r_wr[1] + 0.262, r_wr[2] + 0.078), (0.024, 0.036, 0.020), seg=8, rings=5)
        # left arm supports the rune tome
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.090, sy - 0.130, 0.060)
        l_wr = (sx + 0.050, sy - 0.110, 0.220)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent_dark", lower_mat="accent_dark", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="leather")
        b.ellipsoid("fur", (l_sh[0] + 0.012, l_sh[1] - 0.006, 0.0), (0.092, 0.084, 0.098), seg=14, rings=8)
        b.torus("bronze", (l_wr[0], l_wr[1] - 0.008, l_wr[2] - 0.012), 0.044, 0.012, rot=(72, 0, -8), major_seg=14, minor_seg=6)
        tome(b, center=(0.035, sy - 0.112, 0.305), cover_mat="accent_dark", page_mat="parchment", metal_mat="bronze", gem_mat="gem", rot=(-12, -10, -7), width=0.27, height=0.33, thick=0.085, open_cover=True)
        for k in range(3):
            b.ellipsoid("bone", (0.035 + (k - 1) * 0.055, sy - 0.278, 0.320), (0.015, 0.040, 0.014), rot=(0, 0, (k - 1) * 20), seg=8, rings=5)

    elif role == "ruler":
        a = _northwolf_frame(b, "accent", "cloak_dark", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # wolvenking's green fur-trimmed royal pelt and dark robes
        b.lathe("cloak_dark", [(0.32, y0 + 0.015), (0.295, y0 + 0.06), (0.240, y0 + 0.20), (0.185, hip - 0.03), (0.155, hip + 0.035)], seg=24, scale_xz=(1.0, 0.84), cap_bottom=True)
        mark_trim(b, "bronze", y0 + 0.075, 0.290, 0.018, 0.84)
        mark_trim(b, "gold", y0 + 0.125, 0.270, 0.010, 0.84)
        b.lathe("fur_light", [(0.130, y0 + 0.025), (0.100, y0 + 0.20), (0.075, y0 + 0.36), (0.060, hip - 0.005)], seg=16, center=(0, 0, 0.230), rot=(-5, 0, 0), scale_xz=(0.56, 0.18), cap_bottom=True, cap_top=True)
        for k in range(4):
            yy = y0 + 0.12 + k * 0.085
            zz = 0.270 - k * 0.018
            b.ellipsoid("gem", (0, yy, zz + 0.025), (0.025, 0.032, 0.018), seg=10, rings=6)
            b.torus("bronze", (0, yy, zz + 0.018), 0.033, 0.008, rot=(90, 0, 0), major_seg=12, minor_seg=5)
        # broad fur mantle + green cloak
        b.ellipsoid("fur", (0, sy - 0.010, -0.028), (0.292, 0.118, 0.155), seg=20, rings=9)
        for side in (-1, 1):
            for k in range(3):
                b.ellipsoid("fur_light" if k % 2 == 0 else "fur_dark", (side * (0.17 + k * 0.045), sy + 0.012 - k * 0.030, 0.06 + k * 0.010), (0.080 - k * 0.007, 0.062, 0.086), seg=12, rings=7)
        b.cape("cloak", top_y=sy + 0.015, bottom_y=y0 + 0.11, top_half=0.245, bottom_half=0.34, z_top=-0.10, z_bottom=-0.245, wrap=0.085, cols=8, rows=8, notch=0.05)
        b.cape("fur_dark", top_y=sy + 0.018, bottom_y=sy - 0.12, top_half=0.27, bottom_half=0.31, z_top=-0.105, z_bottom=-0.18, wrap=0.065, cols=7, rows=4)
        b.cape("fur_light", top_y=sy + 0.020, bottom_y=sy - 0.16, top_half=0.075, bottom_half=0.090, z_top=-0.122, z_bottom=-0.186, wrap=0.0, cols=4, rows=4)
        # bronze neck torc with amber gem
        b.torus("bronze", (0, hip + 0.280, 0.095), 0.125, 0.020, rot=(66, 0, 0), major_seg=22, minor_seg=8)
        b.torus("gold", (0, hip + 0.250, 0.105), 0.090, 0.012, rot=(74, 0, 0), major_seg=18, minor_seg=6)
        b.ellipsoid("gem", (0, hip + 0.205, 0.188), (0.042, 0.050, 0.030), seg=12, rings=8)
        b.torus("bronze", (0, hip + 0.205, 0.178), 0.050, 0.010, rot=(90, 0, 0), major_seg=16, minor_seg=6)
        # antler-and-iron crown
        crown(b, "metal_dark", "gem", y=hy + hr[1] * 0.62, x_scale=1.0, z_scale=0.98, band_radius=hr[0] * 0.96, spikes=6, tall=0.078, antler_style=True, ember_style=False)
        b.torus("bronze", (0, hy + hr[1] * 0.62, 0.01), hr[0] * 0.99, 0.012, major_seg=20, minor_seg=6)
        for side in (-1, 1):
            b.ellipsoid("tooth", (side * (hr[0] + 0.018), hy - hr[1] * 0.42, 0.050), (0.018, 0.042, 0.018), seg=8, rings=6)

        # right arm with wolf-head royal scepter
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.100, sy - 0.125, 0.030)
        r_wr = (-sx - 0.112, sy - 0.035, 0.150)
        arm(b, r_sh, r_el, r_wr, upper_mat="accent", lower_mat="accent", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.048, joint_mat="fur_dark")
        b.ellipsoid("fur_dark", (r_sh[0] - 0.014, r_sh[1] - 0.006, 0.0), (0.104, 0.086, 0.108), seg=14, rings=8)
        b.ellipsoid("bronze", (r_sh[0] - 0.018, r_sh[1] + 0.042, 0.025), (0.036, 0.040, 0.038), seg=10, rings=6)
        b.torus("bronze", (r_wr[0], r_wr[1], r_wr[2]), 0.050, 0.014, rot=(46, 0, 10), major_seg=14, minor_seg=6)
        gx, gy, gz = r_wr[0] - 0.010, r_wr[1] - 0.01, r_wr[2] + 0.015
        tip = (gx - 0.040, gy + 0.58, gz + 0.030)
        b.cylinder_between("wood", (gx, gy - 0.11, gz), tip, 0.026, 0.023, seg=12)
        b.ellipsoid("bronze", (gx, gy - 0.126, gz), (0.038, 0.038, 0.038), seg=10, rings=6)
        for k in range(3):
            b.torus("bronze", (gx + (tip[0] - gx) * (0.30 + k * 0.18), gy + (tip[1] - gy) * (0.30 + k * 0.18), gz + (tip[2] - gz) * (0.30 + k * 0.18)), 0.035, 0.011, major_seg=12, minor_seg=6)
        # carved wolf head finial with glowing green gem eyes
        hx0, hy0, hz0 = tip[0], tip[1] + 0.060, tip[2]
        b.ellipsoid("bronze", (hx0, hy0 + 0.020, hz0), (0.075, 0.078, 0.080), seg=16, rings=9)
        b.ellipsoid("bronze", (hx0, hy0 - 0.030, hz0 + 0.070), (0.048, 0.044, 0.085), seg=14, rings=8)
        b.ellipsoid("nose", (hx0, hy0 - 0.050, hz0 + 0.152), (0.022, 0.020, 0.020), seg=8, rings=5)
        for side in (-1, 1):
            b.ellipsoid("bronze", (hx0 + side * 0.050, hy0 + 0.100, hz0 - 0.010), (0.028, 0.075, 0.030), rot=(0, 0, side * -16), seg=10, rings=6)
            b.ellipsoid("gem", (hx0 + side * 0.030, hy0 + 0.024, hz0 + 0.076), (0.015, 0.016, 0.012), seg=8, rings=5)
        for side in (-1, 1):
            b.ellipsoid("tooth", (hx0 + side * 0.024, hy0 - 0.062, hz0 + 0.110), (0.010, 0.026, 0.012), seg=8, rings=5)
            for k in range(2):
                leaf(b, "bronze", (hx0 + side * (0.088 + k * 0.026), hy0 + 0.015 + k * 0.024, hz0 - 0.02), (0.075 - k * 0.012, 0.025, 0.022), rot=(0, 0, side * (18 + k * 22)))
        # left arm rests in cloak
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.118, sy - 0.125, 0.020)
        l_wr = (sx + 0.068, sy - 0.165, 0.135)
        arm(b, l_sh, l_el, l_wr, upper_mat="accent", lower_mat="accent", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.048, joint_mat="fur_dark")
        b.ellipsoid("fur_dark", (l_sh[0] + 0.014, l_sh[1] - 0.006, 0.0), (0.104, 0.086, 0.108), seg=14, rings=8)
        b.ellipsoid("bronze", (l_sh[0] + 0.018, l_sh[1] + 0.042, 0.025), (0.036, 0.040, 0.038), seg=10, rings=6)
        b.torus("bronze", (l_wr[0], l_wr[1], l_wr[2]), 0.050, 0.014, rot=(32, 0, -22), major_seg=14, minor_seg=6)

    else:  # healer
        a = _northwolf_frame(b, "cloth", "leather", "leather")
        y0, hip, sy, sx, hy = a["y0"], a["hip_y"], a["shoulder_y"], a["sx"], a["head_y"]
        hr = a["head_r"]
        # green-and-cream healer robes with mossy apron
        b.lathe("cloth", [(0.30, y0 + 0.015), (0.275, y0 + 0.06), (0.225, y0 + 0.19), (0.172, hip - 0.02), (0.150, hip + 0.03)], seg=22, scale_xz=(1.0, 0.83), cap_bottom=True)
        mark_trim(b, "accent", y0 + 0.075, 0.275, 0.022, 0.83)
        mark_trim(b, "bronze", y0 + 0.115, 0.258, 0.010, 0.83)
        b.cape("accent_dark", top_y=hip + 0.13, bottom_y=hip - 0.21, top_half=0.095, bottom_half=0.120, z_top=0.145, z_bottom=0.185, wrap=-0.01, cols=6, rows=6, notch=0.02)
        b.torus("bronze", (0, hip - 0.11, 0.175), 0.052, 0.012, rot=(84, 0, 0), major_seg=18, minor_seg=6)
        b.box("bronze", (0, hip - 0.11, 0.180), (0.062, 0.016, 0.016))
        b.box("bronze", (0, hip - 0.11, 0.180), (0.016, 0.082, 0.016))
        b.ellipsoid("gem", (0, hip - 0.11, 0.192), (0.024, 0.024, 0.016), seg=10, rings=6)
        # moss growths on the shoulders, green mantle
        for side in (-1, 1):
            for k in range(2):
                b.ellipsoid("accent" if k == 0 else "accent_light", (side * (0.175 + k * 0.030), sy + 0.060 + k * 0.010, 0.045), (0.060 - k * 0.010, 0.036, 0.070), rot=(0, 0, side * (18 + k * 12)), seg=12, rings=7)
        b.torus("accent", (0, sy - 0.055, 0.0), 0.245, 0.020, rot=(10, 0, 0), major_seg=22, minor_seg=7)
        b.ellipsoid("gem", (0, sy - 0.052, 0.150), (0.046, 0.050, 0.022), seg=12, rings=6)
        # healer's circlet of bone and green feathers
        b.torus("bone", (0, hy + hr[1] * 0.44, 0.010), hr[0] * 0.98, 0.014, major_seg=20, minor_seg=6)
        b.ellipsoid("gem", (0, hy + hr[1] * 0.45, hr[2] * 1.08), (0.030, 0.044, 0.020), seg=10, rings=6)
        for side in (-1, 1):
            for k in range(2):
                leaf(b, "accent_light" if k == 0 else "fur_light", (side * (hr[0] * 1.0 + 0.036 + k * 0.024), hy + hr[1] * (0.62 + k * 0.20), -0.02), (0.070 - k * 0.010, 0.024, 0.020), rot=(-6, 0, side * (-16 + k * 22)))
            b.ellipsoid("gem", (side * (hr[0] + 0.018), hy - hr[1] * 0.40, 0.045), (0.020, 0.034, 0.018), seg=8, rings=6)
        # medicine satchel with green vials + herb sprigs
        satchel(b, "leather", "leather_light", "bronze", center=(0.250, hip + 0.025, 0.060), rot=(4, -18, -6), scale=1.0, vial_liquid="gem", vial_glow="glow", glass="glass")
        b.cylinder_between("leather", (-0.115, sy + 0.030, 0.090), (0.20, hip + 0.095, 0.145), 0.024, 0.024, seg=8)
        b.cylinder_between("leather", (-0.115, sy + 0.030, -0.020), (0.21, hip + 0.095, -0.035), 0.024, 0.024, seg=8)
        b.cylinder_between("leather", (0.225, hip + 0.100, 0.120), (0.248, hip + 0.055, 0.088), 0.024, 0.024, seg=8)
        for k, side in enumerate((-1, 1)):
            b.cylinder_between("wood", (0.215 + side * 0.055, hip + 0.085, 0.070), (0.200 + side * 0.085, hip + 0.185, 0.080), 0.010, 0.007, seg=7)
            leaf(b, "accent", (0.190 + side * 0.095, hip + 0.205, 0.082), (0.045, 0.080, 0.018), rot=(0, 0, side * 30 + 15))
            leaf(b, "accent_light", (0.220 + side * 0.075, hip + 0.180, 0.082), (0.040, 0.065, 0.016), rot=(0, 0, side * -30))

        # right arm raises a glowing emerald flask
        r_sh = (-sx - 0.018, sy, 0.0)
        r_el = (-sx - 0.100, sy - 0.125, 0.070)
        r_wr = (-sx - 0.050, sy - 0.110, 0.220)
        arm(b, r_sh, r_el, r_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (r_sh[0] - 0.012, r_sh[1] - 0.010, 0.0), (0.092, 0.084, 0.094), seg=14, rings=8)
        b.torus("accent", (r_wr[0], r_wr[1], r_wr[2] - 0.012), 0.046, 0.014, rot=(74, 0, -8), major_seg=14, minor_seg=6)
        potion_bottle(b, "gem", "glow", "glass", "cork", "bronze", center=(r_wr[0] + 0.014, r_wr[1] + 0.010, r_wr[2] + 0.050), scale=1.08, rot=(6, 0, -8), style="flask")
        for ox, oy, oz, rr in ((-0.112, 0.150, 0.040, 0.014), (0.095, 0.200, 0.015, 0.011), (0.030, -0.180, 0.022, 0.010)):
            b.ellipsoid("glow", (r_wr[0] + ox, r_wr[1] + oy, r_wr[2] + 0.050 + oz), (rr, rr * 1.2, rr), seg=8, rings=5)

        # left hand rests on satchel
        l_sh = (sx + 0.018, sy, 0.0)
        l_el = (sx + 0.110, sy - 0.125, 0.030)
        l_wr = (sx + 0.080, sy - 0.180, 0.125)
        arm(b, l_sh, l_el, l_wr, upper_mat="cloth", lower_mat="cloth", hand_mat="fur", r_upper=0.064, r_elbow=0.060, r_wrist=0.046, joint_mat="cloth_shade")
        b.ellipsoid("cloth", (l_sh[0] + 0.012, l_sh[1] - 0.010, 0.0), (0.092, 0.084, 0.094), seg=14, rings=8)
        b.torus("accent", (l_wr[0], l_wr[1] + 0.012, l_wr[2] - 0.005), 0.046, 0.014, rot=(34, 0, -22), major_seg=14, minor_seg=6)
