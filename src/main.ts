import { bootstrapDocument } from "./game/bootstrap";
import { rawGameContent } from "./game/content";
import { createEngine } from "./render/createEngine";

bootstrapDocument(document, rawGameContent, createEngine);
