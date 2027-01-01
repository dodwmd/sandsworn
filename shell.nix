# Dev environment for the game (NixOS). Enter with: nix-shell
{ pkgs ? import <nixpkgs> { } }:

let
  # Blender with the MCP add-on on a virtual display, so no desktop session is needed.
  # Usage: blender-mcp install | start | stop | status | log   (SANDSWORN_MCP_PORT overrides 9876)
  blenderMcp = pkgs.writeShellScriptBin "blender-mcp" ''
    port="''${SANDSWORN_MCP_PORT:-9876}"
    state="''${XDG_RUNTIME_DIR:-/tmp}/sandsworn-blender-mcp"
    mkdir -p "$state"
    pidfile="$state/$port.pid"
    logfile="$state/$port.log"
    boot="''${SANDSWORN_ROOT:-$PWD}/assets/tools/mcp_boot.py"
    blender=${pkgs.blender}/bin/blender
    version="$($blender --version | sed -n 's/^Blender \([0-9]*\.[0-9]*\).*/\1/p' | head -1)"
    addon="$HOME/.config/blender/$version/scripts/addons/blender_mcp.py"

    listening() { ${pkgs.iproute2}/bin/ss -ltn "sport = :$port" | grep -q LISTEN; }
    running() { [ -f "$pidfile" ] && kill -0 "$(cat "$pidfile")" 2>/dev/null; }
    owned() {
      pid="$(cat "$pidfile" 2>/dev/null)" || return 1
      tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null | grep -q "xvfb-run.*mcp_boot.py" \
        && [ "$(${pkgs.procps}/bin/ps -o pgid= -p "$pid" | tr -d ' ')" = "$pid" ]
    }

    case "''${1:-status}" in
      install)
        ${pkgs.uv}/bin/uvx mcp-for-blender@2.7.0 install-addon ;;
      start)
        if running || listening; then echo "already up on port $port"; exit 0; fi
        if [ ! -f "$addon" ]; then
          echo "add-on missing ($addon); run: blender-mcp install" >&2; exit 1
        fi
        SANDSWORN_MCP_PORT="$port" LIBGL_ALWAYS_SOFTWARE=1 \
          ${pkgs.util-linux}/bin/setsid ${pkgs.xvfb-run}/bin/xvfb-run -a -s "-screen 0 1920x1080x24" \
          $blender --factory-startup --python "$boot" \
          > "$logfile" 2>&1 &
        echo $! > "$pidfile"
        for _ in $(seq 1 60); do
          listening && { echo "up on port $port (log: $logfile)"; exit 0; }
          sleep 1
        done
        echo "not listening after 60s; see $logfile" >&2; exit 1 ;;
      stop)
        if running && owned; then kill -- "-$(cat "$pidfile")" 2>/dev/null
        elif running; then echo "pid $(cat "$pidfile") is not the xvfb-run started here; not signalling it" >&2; fi
        rm -f "$pidfile"; echo stopped ;;
      status)
        if listening; then echo "up on port $port"; else echo "down"; exit 1; fi ;;
      log) tail -n 40 "$logfile" ;;
      *) echo "usage: blender-mcp install|start|stop|status|log" >&2; exit 2 ;;
    esac
  '';
in
pkgs.mkShell {
  name = "sandsworn-dev";

  packages = with pkgs; [
    # Web / game toolchain (Babylon.js + TypeScript + Vite)
    nodejs_22
    pnpm
    typescript-language-server   # used by the typescript-lsp Claude plugin

    # Spec Kit CLI (specify) and Python tooling
    uv
    git
    jq               # used by tests/unit/overlap-script.test.ts
    util-linux       # setsid (quality.sh), flock (slot.sh)
    procps           # ps (clean-procs.sh)
    gh               # overlap.sh, publish-release.sh
    systemd          # systemd-run, systemctl: run-target.sh memory ceiling

    # 3D modelling & animation (open source)
    blender          # models, rigging, animation, glTF export
    xvfb-run         # virtual display so Blender (and its MCP add-on) runs without a desktop
    blenderMcp       # `blender-mcp install|start|stop|status|log`
    meshlab          # mesh inspection / cleanup / decimation
    assimp           # convert between 3D formats on the CLI

    # Textures & 2D art (open source)
    krita
    gimp
    inkscape

    # Audio (open source)
    audacity
    lmms

    # Browser for playtesting
    chromium

    # Release packaging (make package)
    zip
  ];

  shellHook = ''
    export PATH="$HOME/.local/bin:$PATH"
    # Installs glTF optimisation CLI locally on first use: npx @gltf-transform/cli
    echo "Sandsworn dev shell: node $(node --version), blender $(blender --version 2>/dev/null | head -1)"
  '';
}
