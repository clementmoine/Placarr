import { describe, expect, it } from "vitest";

import { clientManifestUrl, parseClientFiles } from "./mtgoClient";
import { parseCardSet } from "./cardData";

describe("clientManifestUrl", () => {
  it("relit l'adresse de la version en cours", () => {
    const deployment = `<assemblyIdentity name="MTGO.application" version="3.4.161.4724" />
      <dependentAssembly dependencyType="install" codebase="3.4.161.4724.20261217140141\\MTGO.exe.manifest" size="475292">`;
    expect(clientManifestUrl(deployment)).toBe(
      "http://mtgo.patch.daybreakgames.com/patch/mtg/live/client/3.4.161.4724.20261217140141/MTGO.exe.manifest",
    );
  });

  it("refuse une adresse qui sort du client", () => {
    expect(() =>
      clientManifestUrl(`codebase="https://exemple.test/MTGO.exe.manifest"`),
    ).toThrow();
    expect(() => clientManifestUrl("<html>403</html>")).toThrow();
  });
});

describe("parseClientFiles", () => {
  it("donne l'empreinte de chaque fichier de données", () => {
    const manifest = `
      <file name="frame.db" size="1212416"><hash><dsig:DigestValue>abc=</dsig:DigestValue></hash></file>
      <file name="CardDataSource\\client_BLB.xml" size="543848" writeableType="applicationData">
        <hash><dsig:DigestValue>tzDq=</dsig:DigestValue></hash></file>`;
    expect([...parseClientFiles(manifest)]).toEqual([
      ["frame.db", "abc="],
      ["CardDataSource/client_BLB.xml", "tzDq="],
    ]);
  });
});

describe("parseCardSet", () => {
  it("relie le numéro de catalogue à l'illustration, sans les copies", () => {
    const xml = `<CardSet id="BLB">
      <DigitalObject DigitalObjectCatalogID="DOC_129375">
        <ARTID value="438017"/><FRAMESTYLE value="31"/><PREMIUM_EFFECT value="1"/>
      </DigitalObject>
      <DigitalObject DigitalObjectCatalogID="DOC_129376">
        <CLONE_ID value="129375"/><IS_FOIL/>
      </DigitalObject></CardSet>`;
    expect(parseCardSet(xml)).toEqual({ 129375: [438017, 31, 1] });
  });

  it("écarte un encadré de texte déplacé, dont le cadre n'est pas géré", () => {
    const xml = `<DigitalObject DigitalObjectCatalogID="DOC_1">
      <ARTID value="2"/><FRAMESTYLE value="31"/><PREMIUM_EFFECT value="1"/>
      <TEXT_POSITION value="1"/></DigitalObject>`;
    expect(parseCardSet(xml)).toEqual({});
  });
});
