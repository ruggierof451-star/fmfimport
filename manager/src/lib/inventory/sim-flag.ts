/** Il simulatore esiste solo fuori produzione. */
export const simEnabled = () => process.env.NODE_ENV !== "production" && process.env.INV_SIMULATOR !== "off";
