# Dev environment for the game (NixOS). Enter with: nix-shell
{ pkgs ? import <nixpkgs> { } }:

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

    # 3D modelling & animation (open source)
    blender          # models, rigging, animation, glTF export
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
