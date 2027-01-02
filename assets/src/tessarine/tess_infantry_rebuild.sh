#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_infantry_rebuild.sh [export]
# Clean rebuild of the four Tessarine infantry states; see tess_figure_rebuild.sh for what it checks and prints.
exec "$(dirname "$0")/tess_figure_rebuild.sh" tessarine/infantry infantry tess_infantry.py tess_infantry_maps "${1:-compare}"
