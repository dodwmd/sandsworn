const BARE_BABYLON_IMPORT =
  /(?:\bfrom|\bimport)[\s(]*["']@babylonjs\/core(?:\/(?:index(?:\.js)?)?)?["']/;

export function importsBareBabylonCore(source: string): boolean {
  return BARE_BABYLON_IMPORT.test(source);
}
