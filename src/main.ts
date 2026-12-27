import { bootstrapDocument } from "./game/bootstrap";
import { rawGameContent } from "./data/content";
import { createWorkerTransport } from "./game/workerTransport";
import { createEngine } from "./render/createEngine";

bootstrapDocument(document, rawGameContent, createEngine, createWorkerTransport);
