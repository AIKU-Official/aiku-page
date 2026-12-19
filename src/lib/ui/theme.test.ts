import { describe, expect, it } from "vitest";

import { THEME_STORAGE_KEY, themeScript } from "./theme";

// Runs the inline <head> script against a stored value and a device setting,
// and returns the theme it put on <html>.
function run(stored: string | null, deviceDark: boolean, storageThrows = false) {
  const documentElement = { dataset: {} as Record<string, string> };
  const localStorage = {
    getItem: (key: string) => {
      if (storageThrows) throw new Error("blocked");
      return key === THEME_STORAGE_KEY ? stored : null;
    },
  };
  const matchMedia = () => ({ matches: deviceDark });
  new Function("document", "localStorage", "matchMedia", themeScript)(
    { documentElement },
    localStorage,
    matchMedia,
  );
  return documentElement.dataset.theme;
}

describe("themeScript", () => {
  it("follows the device when nothing is stored", () => {
    expect(run(null, true)).toBe("dark");
    expect(run(null, false)).toBe("light");
  });

  it("keeps a stored choice whatever the device says", () => {
    expect(run("light", true)).toBe("light");
    expect(run("dark", false)).toBe("dark");
  });

  it("ignores an unknown stored value and unreadable storage", () => {
    expect(run("sepia", true)).toBe("dark");
    expect(run(null, false, true)).toBe("light");
  });
});
