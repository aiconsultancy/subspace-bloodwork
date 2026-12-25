const TOKEN = /"[^"]*"|\w+|[(),=]/gu;

/**
 * Whether code with this condition is there when `feature` is off: yes, no, or
 * undefined if that depends on something else, such as the platform.
 */
const withoutFeature = (cfg: string, feature: string): boolean | undefined => {
  const tokens = cfg.match(TOKEN) ?? [];
  let at = 0;
  const read = (): boolean | undefined => {
    const word = tokens[at];
    at += 1;
    if (tokens[at] === "=") {
      const value = tokens[at + 1];
      at += 2;
      return word === "feature" && value === `"${feature}"` ? false : undefined;
    }
    if (tokens[at] !== "(") {
      return undefined;
    }
    const parts: Array<boolean | undefined> = [];
    for (at += 1; at < tokens.length && tokens[at] !== ")";) {
      parts.push(read());
      at += tokens[at] === "," ? 1 : 0;
    }
    at += 1;
    if (word === "not") {
      return parts[0] === undefined ? undefined : !parts[0];
    }
    // One of these decides `all` or `any`, whatever the others are.
    const decides = word === "any";
    if (parts.includes(decides)) {
      return decides;
    }
    return parts.includes(undefined) ? undefined : !decides;
  };
  return read();
};

/** Whether code with all these conditions is there only if `feature` is on. */
export const needsFeature = (
  cfg: ReadonlyArray<string>,
  feature: string,
): boolean => cfg.some((one) => withoutFeature(one, feature) === false);
