// world.js — всё, чему нужен three.js: сцена, материалы, клиентка, платье, шаги. Отдельный кусок: main.js зовёт его через import(), когда на экране уже лежит письмо
// и палец работает (STORE.md, «Как открывается игра»). Модули стола отсюда ничего брать не должны — иначе three.js снова поедет до первого экрана.
export { createTechnique } from './technique.js';
import { createFabric } from './steps/fabric.js';
import { createShape } from './steps/shape.js';
import { createCut } from './steps/cut.js';
import { createSew } from './steps/sew.js';
import { createDecor } from './steps/decor.js';
import { createReveal } from './steps/reveal.js';

export { createStage } from './stage.js';
export { createMaterials } from './materials.js';
export { loadHeroine } from './heroine.js';
export { createGarment, growGarment } from './garment.js';     // grow — то же платье порциями, под столом с письмом
export { createTwirl } from './steps/twirl.js';
/** Шаги заказа по именам из core.CFG.steps. */
export const MAKERS = { fabric: createFabric, shape: createShape, cut: createCut, sew: createSew, decor: createDecor, reveal: createReveal };
