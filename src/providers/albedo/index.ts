import { defineProvider } from "@/providers/shared/defineProvider";
import {
  localLogoCatalogue,
  shelfArtMappingProbe,
} from "@/providers/shared/shelfArtCatalogue";

const repository = "https://github.com/mluizvitor/es-theme-albedo";
const cdn = "https://raw.githubusercontent.com/mluizvitor/es-theme-albedo/main";
const logos = [
  ["Final Fantasy", "Final Fantasy"],
  ["Mario", "Mario"],
  ["Metroid", "Metroid"],
  ["Persona", "Persona"],
  ["Pokémon", "Pokemon"],
  ["SaGa", "SaGa"],
  ["Zelda", "Zelda"],
  ["PlayStation", "psx"],
  ["PlayStation Portable", "psp"],
  ["Game Boy", "gb"],
  ["Game Boy Advance", "gba"],
  ["Game Boy Color", "gbc"],
  ["Nintendo 64", "n64"],
  ["Nintendo DS", "nds"],
  ["Super Nintendo", "snes"],
  ["Mega Drive", "megadrive"],
  ["Dreamcast", "dreamcast"],
  ["Saturn", "saturn"],
] as const;

const shelfArt = localLogoCatalogue(
  "albedo",
  async () =>
    logos.flatMap(([name, file]) =>
      ["", "mono/"].map((variant) => {
        const asset = `assets/logos/${variant}${encodeURIComponent(file)}.svg`;
        return {
          name,
          art: {
            kind: "logo",
            label: name,
            tags: [variant ? "monochrome" : "color"],
            url: `${cdn}/${asset}`,
            sourceUrl: `${repository}/blob/main/${asset}`,
            provider: "albedo",
            providerLabel: "Albedo",
          },
        };
      }),
    ),
  {
    "super mario": "mario",
    "the legend of zelda": "zelda",
    ps1: "playstation",
    psp: "playstation portable",
  },
);

export const albedoModule = defineProvider({
  info: {
    id: "albedo",
    label: "Albedo",
    types: ["games"],
    capabilities: ["shelfArt"],
    auth: { kind: "none" },
    supplyMode: "local_catalog",
    canonical: false,
    websiteUrl: repository,
    shelfArtOrigins: [{ prefix: `${cdn}/assets/logos/` }],
  },
  ...shelfArt,
  ...shelfArtMappingProbe(shelfArt, { name: "Nintendo DS", type: "games" }),
});
