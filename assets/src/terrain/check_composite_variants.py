"""Selftest for check_composite: each breakage of the field compositing must be caught."""

from unittest import mock

import check_composite
import glint_world
import palette
from periodic import shifted_maximum


def lip_smeared_west(mask, length):
    return shifted_maximum(mask, range(-length, 1), 1)


def lip_smeared_south(mask, length):
    return shifted_maximum(mask, range(length + 1), 0)


def variants():
    share = glint_world.LIP_STAGE_SHARE
    return {
        "stage weights without the sand remainder": mock.patch.object(glint_world, "sand_remainder", lambda weights: 0.0 * weights["full"]),
        "lip smeared west": mock.patch.object(glint_world, "smear_east", lip_smeared_west),
        "lip smeared south": mock.patch.object(glint_world, "smear_east", lip_smeared_south),
        "lip band four times as long": mock.patch.object(glint_world, "LIP_LENGTH_PX", 4 * glint_world.LIP_LENGTH_PX),
        "lip footprint that includes spent ground": mock.patch.multiple(glint_world, CRUST_STAGES=palette.STAGES, LIP_STAGE_SHARE={**share, "spent": 1.0}),
        "lip as strong on thin crust as on full": mock.patch.dict(glint_world.LIP_STAGE_SHARE, {"medium": 1.0, "thin": 1.0}),
    }


def selftest(images, quiet):
    missed = []
    for label, patch in variants().items():
        with patch:
            failures = quiet(check_composite.composite_failures, images)
        print(f"SELFTEST {label}: {'caught' if failures else 'MISSED'} {failures[:2]}")
        if not failures:
            missed.append(label)
    return missed
