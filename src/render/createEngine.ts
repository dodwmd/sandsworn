import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.dom";
import "@babylonjs/core/Engines/AbstractEngine/abstractEngine.stencil";
import "@babylonjs/core/Engines/Extensions/engine.alpha";
import "@babylonjs/core/Engines/Extensions/engine.dynamicBuffer";
import "@babylonjs/core/Engines/Extensions/engine.rawTexture";
import "@babylonjs/core/Engines/Extensions/engine.uniformBuffer";
import { ThinEngine } from "@babylonjs/core/Engines/thinEngine";

const ANTIALIAS = true;
const ADAPT_TO_DEVICE_RATIO = false;

export function createEngine(canvas: HTMLCanvasElement): ThinEngine {
  return new ThinEngine(canvas, ANTIALIAS, undefined, ADAPT_TO_DEVICE_RATIO);
}
