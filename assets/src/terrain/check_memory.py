"""Disk and GPU memory for the terrain set plus the reserves 5.5 lists for later work (glint, masks, second normal). All MiB."""

import os

import palette

MIB = 1024 * 1024
DISK_BUDGET_MIB = 7.0
GPU_BUDGET_MIB = 12.0
BC7_BYTES_PER_PIXEL = 1.0
RGBA8_BYTES_PER_PIXEL = 4.0
MIP_CHAIN = 4.0 / 3.0
RESERVED_PIXELS = {"glint 1024 px": 1024 * 1024, "4 masks 256 px": 4 * 256 * 256, "second normal 128 px": 128 * 128}


def gpu_mib(pixels, bytes_per_pixel):
    return pixels * bytes_per_pixel * MIP_CHAIN / MIB


def terrain_pixels():
    return sum(size * size for size in palette.SIZES.values())


def reserved_pixels():
    return sum(RESERVED_PIXELS.values())


def memory_report(paths):
    disk = sum(os.path.getsize(path) for path in paths.values())
    for name, path in paths.items():
        print(f"SIZE {name}: {os.path.getsize(path)} bytes on disk")
    totals = {
        "RGBA8": gpu_mib(terrain_pixels() + reserved_pixels(), RGBA8_BYTES_PER_PIXEL),
        "BC7": gpu_mib(terrain_pixels() + reserved_pixels(), BC7_BYTES_PER_PIXEL),
    }
    print(f"MEMORY disk {disk / MIB:.2f} MiB; terrain set GPU with mips RGBA8 {gpu_mib(terrain_pixels(), RGBA8_BYTES_PER_PIXEL):.2f} MiB, BC7 {gpu_mib(terrain_pixels(), BC7_BYTES_PER_PIXEL):.2f} MiB")
    print(f"MEMORY with reserves ({', '.join(RESERVED_PIXELS)}): RGBA8 {totals['RGBA8']:.2f} MiB, BC7 {totals['BC7']:.2f} MiB, budget {GPU_BUDGET_MIB:.0f} MiB")
    failures = []
    if disk > DISK_BUDGET_MIB * MIB:
        failures.append(f"disk total {disk / MIB:.2f} MiB over {DISK_BUDGET_MIB} MiB")
    if totals["BC7"] > GPU_BUDGET_MIB:
        failures.append(f"BC7 GPU total with reserves {totals['BC7']:.2f} MiB over {GPU_BUDGET_MIB:.0f} MiB")
    return failures
