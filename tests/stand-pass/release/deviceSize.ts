// The word between the width loop of the kit (shard.ts) and a walk that sizes the device itself (`wm size`): the width emulated over CDP
// lies over the device's own size and either holds against it or falls off at the first screenshot, so it is taken off first.
let off: () => Promise<void> = async () => {};
/** shard.ts says how the width of its loop is taken off. */
export const onDeviceSizes = (take: () => Promise<void>): void => { off = take; };
/** Call it before each `wm size`. */
export const deviceSizes = (): Promise<void> => off();
