import { bootstrapDocument } from "./game/bootstrap";
import { rawGameContent } from "./data/content";
import { createEngine } from "./render/createEngine";

bootstrapDocument(document, rawGameContent, createEngine);
