import { ThinEngine } from "@babylonjs/core/Engines/thinEngine";
import { bootstrapDocument } from "./game/bootstrap";
import { rawGameContent } from "./game/content";

bootstrapDocument(document, rawGameContent, (canvas) => new ThinEngine(canvas, true));
