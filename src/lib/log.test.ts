import { afterEach, describe, expect, it, vi } from "vitest";

import { createLog, logLevelThreshold } from "@/lib/log";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("createLog", () => {
  it("préfixe le contexte et passe les détails tels quels", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const error = new Error("boom");
    createLog("Prices").warn("Cote illisible", error);
    expect(warn).toHaveBeenCalledWith("[Prices] Cote illisible", error);
  });

  it("écrit la ligne telle quelle sans contexte", () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    createLog().info("[FoilExtract] étape 3");
    expect(info).toHaveBeenCalledWith("[FoilExtract] étape 3");
  });

  it("passe une erreur seule après le contexte", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const boom = new Error("boom");
    createLog("App").error(boom);
    createLog().error(boom);
    expect(error).toHaveBeenNthCalledWith(1, "[App]", boom);
    expect(error).toHaveBeenNthCalledWith(2, boom);
  });

  it("compose le contexte d'un journal enfant", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    createLog("Prices").child("Source").error("Échec");
    expect(error).toHaveBeenCalledWith("[Prices:Source] Échec");
  });

  it("tait debug par défaut et le montre avec LOG_LEVEL=debug", () => {
    const debug = vi.spyOn(console, "debug").mockImplementation(() => {});
    const log = createLog("X");
    log.debug("caché");
    expect(debug).not.toHaveBeenCalled();
    vi.stubEnv("LOG_LEVEL", "DEBUG");
    log.debug("visible");
    expect(debug).toHaveBeenCalledWith("[X] visible");
  });

  it("filtre sous le seuil demandé", () => {
    vi.stubEnv("LOG_LEVEL", "warn");
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const log = createLog("X");
    log.info("tu");
    log.warn("dit");
    expect(info).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledWith("[X] dit");
  });

  it("garde le niveau par défaut sur une valeur inconnue", () => {
    vi.stubEnv("LOG_LEVEL", "bavard");
    expect(logLevelThreshold()).toBe("info");
  });
});
