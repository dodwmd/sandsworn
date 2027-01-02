"""Clearance of the marksman's cloak through the clips: its lower wall is never cut by, or pressed on, another part.

The cloak is pressed into the tunic at its top on purpose (that is what holds it), so the rule covers the hem zone only: the
near-vertical triangles of the cloak whose centre is below `HEM_ZONE_TOP`. In the rest pose and in every walk and fire pose that
zone keeps `RIM_CLEARANCE` from every other part except the arms, whose sleeves swing under it. The wreck has a scorched stub
and no hem to clear. TEAM triangles are never cut by a triangle of another part (tess_infantry_clearance), and no leg or gaiter
edge passes through the rifle, its stock or its rest in any pose.
"""

import numpy as np

import tess_infantry_clearance as shared
import tess_infantry_mesh as mesh

RIM_CLEARANCE = 0.015
RIM_PART = "mantle"
RIM_EXEMPT = ("arm_L", "arm_R")
HEM_ZONE_TOP = 0.45
WEAPON_PARTS = ("rifle", "stock", "rest")
LEG_PARTS = ("leg_L", "leg_R", "gaiter_L", "gaiter_R")


def hem_zone(triangles):
    wall = shared.hem_wall(triangles)
    return wall[wall[..., 2].mean(axis=1) < HEM_ZONE_TOP]


def rim_problems(soup, label, wear):
    if RIM_PART not in soup or wear == 0:
        return []
    rim, rest = hem_zone(soup[RIM_PART]), shared.others(soup, RIM_PART, RIM_EXEMPT)
    if not len(rim) or mesh.bounds_gap(rim, rest) > RIM_CLEARANCE:
        return []
    distance = mesh.gap(rim, rest)
    return [f"{label}: the cloak hem is {distance:.4f} from another part, under {RIM_CLEARANCE}"] if distance < RIM_CLEARANCE else []


def weapon_problems(soup, label):
    """No edge of a leg passes through the rifle, its stock or its rest, or the other way round, in any pose."""
    problems = []
    for weapon in WEAPON_PARTS:
        for leg in LEG_PARTS:
            if weapon in soup and leg in soup:
                cuts = mesh.crossings(soup[weapon], soup[leg]) + mesh.crossings(soup[leg], soup[weapon])
                problems += [f"{label}: {cuts} edges cross between {leg} and the {weapon}"] if cuts else []
    return problems


def clearance_problems(soup, team, label, wear):
    return rim_problems(soup, label, wear) + shared.team_cut_problems(soup, team, label) + weapon_problems(soup, label)


def hem_gaps(soup):
    """Smallest distance of the cloak hem zone to any other part, arms excluded (for the record)."""
    rim, rest = hem_zone(soup[RIM_PART]), shared.others(soup, RIM_PART, RIM_EXEMPT)
    return float(mesh.gap(rim, rest)) if len(rim) and len(rest) else float(np.inf)
