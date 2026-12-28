import type { ModelDef, ModelVerb } from "../types";
import { MODELS_GROUP_12 } from "./modelsGroup12";
import { MODELS_GROUP_3_IR_OIR } from "./modelsGroup3IrOir";
import { MODELS_GROUP_3_RE } from "./modelsGroup3Re";

const ALL_DEFS: readonly ModelDef[] = [
  ...MODELS_GROUP_12,
  ...MODELS_GROUP_3_IR_OIR,
  ...MODELS_GROUP_3_RE,
];

export const MODEL_LIST: readonly ModelVerb[] = ALL_DEFS.map((def, idx) => ({
  ...def,
  number: idx + 1,
}));

export const MODEL_BY_ID: Readonly<Record<string, ModelVerb>> = Object.fromEntries(
  MODEL_LIST.map((model) => [model.id, model])
);

export function getModel(id: string): ModelVerb {
  const model = MODEL_BY_ID[id];
  if (!model) {
    throw new Error(`Unknown conjugation model: ${id}`);
  }
  return model;
}
