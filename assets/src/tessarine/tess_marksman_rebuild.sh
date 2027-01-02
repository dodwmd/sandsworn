#!/usr/bin/env bash
# Usage: assets/src/tessarine/tess_marksman_rebuild.sh [export]
# Clean rebuild of the four Tessarine gale marksman states; see tess_figure_rebuild.sh for what it checks and prints.
exec "$(dirname "$0")/tess_figure_rebuild.sh" tessarine/marksman gale-marksman tess_marksman.py tess_marksman_maps "${1:-compare}"
