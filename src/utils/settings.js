/** Settings that guests are allowed to see. Never includes the PIN hash. */
export function publicSettings(settings) {
  const { name, tables, tax, cats } = settings;
  return { name, tables, tax, cats };
}

/** Settings for the staff screens. */
export function staffSettings(settings) {
  const { pinHash, ...rest } = settings;
  return rest;
}
