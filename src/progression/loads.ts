/**
 * Load arithmetic on a step grid (SPEC §7, simplified by D14: no equipment profiles). The user
 * can type any weight; the engine proposes the current load plus or minus whole steps.
 * All values are integer thousandths of the exercise's unit.
 */

export const toMilli = (value: number): number => Math.round(value * 1000);

export const fromMilli = (milli: number): number => milli / 1000;

/** One step up. */
export const nextLoad = (load: number, step: number): number => load + step;

/** n steps down, never below zero. */
export const stepDown = (load: number, n: number, step: number): number =>
    Math.max(0, load - n * step);

/**
 * The heaviest load at most `target`, on the grid of whole steps below `anchor` (the current
 * load): 8 kg in 1.25 kg steps gives 6.75, 5.5… so the user stays on weights they can make.
 */
export const roundDownFrom = (anchor: number, target: number, step: number): number => {
    if (target >= anchor) return anchor;
    if (step <= 0) return Math.max(0, target);
    const steps = Math.ceil((anchor - target) / step);
    return Math.max(0, anchor - steps * step);
};
