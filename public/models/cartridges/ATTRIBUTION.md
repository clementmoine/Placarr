# Cartridge and UMD models

Every model is distributed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) and sourced from [ZNeko Launcher](https://github.com/zneko-org/zneko-launcher/tree/main/models), unless its row says otherwise. Credits below come from the metadata embedded in each Sketchfab export, else from ZNeko's own attribution file. Placarr replaces the label at display time.

| File | Platform | Model | Author |
| --- | --- | --- | --- |
| `ds.glb` | Nintendo DS | [Nintendo Ds cartridge (preset)](https://sketchfab.com/3d-models/nintendo-ds-cartridge-preset-01e161c3e7c24b40888fdf94ad003501) | littlengvfx |
| `3ds.glb` | Nintendo 3DS | [3DS Cartridge](https://sketchfab.com/3d-models/3ds-cartridge-e075af04a56f4d31bbd7d92365f1d8fc) | SGLilac |
| `switch.glb` | Nintendo Switch / Switch 2 | [Nintendo Switch Cartridge](https://sketchfab.com/3d-models/nintendo-switch-cartridge-94e7c74e664849d490f136cb8acca86a) | crocoman2019 |
| `gb.glb` | Game Boy | [Gameboy Cartridge lowpoly](https://sketchfab.com/3d-models/gameboy-cartridge-lowpoly-8b9728eab16c4056ac2636ae7f0f038f) | Bob |
| `gbc.glb` | Game Boy Color | Game Boy Color Cartridge | [Guigashow](https://github.com/guisaifora-lab) |
| `gba.glb` | Game Boy Advance | [Pokemon Cartridge (Gameboy)](https://sketchfab.com/3d-models/pokemon-cartridge-gameboy-7d79300f91a441d0ba520fdbd268aa5f) | thegraphicsgeek |
| `nes.glb` | NES | [NES Cartridge \| Super Mario Bros](https://sketchfab.com/3d-models/nes-cartridge-super-mario-bros-098096e53cfc4f42a2ec833aff20fbea) | ConnorMartin |
| `snes-pal.glb` | Super Nintendo (PAL) | [Super Nintendo Cartridge](https://sketchfab.com/3d-models/super-nintendo-cartridge-b2076d8a65d648ff99bf51ca9d5fca2a) | SomeKevin |
| `n64.glb` | Nintendo 64 | [N64_ Starfox](https://sketchfab.com/3d-models/n64--starfox-c12d177a45a447189848953e930ee9e9) | c4m5ron |
| `md.glb` | Mega Drive | [Sonic 2 Mega Drive Cartridge](https://sketchfab.com/3d-models/sonic-2-mega-drive-cartridge-4c453f8527384c718f652a9f04067119) | Naser |
| `sms.glb` | Master System | Master System Cartridge | [Guigashow](https://github.com/guisaifora-lab) |
| `gg.glb` | Game Gear | Game Gear Cartridge | [Guigashow](https://github.com/guisaifora-lab) |
| `umd.glb` | PSP (UMD) | [PSP UMD](https://sketchfab.com/3d-models/psp-umd-c7948faaa2f14d65a0c701cebbf93729) | Cutlass Digital (exported as topoleer) |
| `atari2600.glb` | Atari 2600 | [ATARI 2600](https://sketchfab.com/3d-models/atari-2600-f9ec8aa8e4fa454cbbe821a23ca6e83d) | [Rusty Hardy](https://sketchfab.com/rustificus) |
| `neogeo.glb` | Neo Geo AES | [Neogeo cartridge](https://www.thingiverse.com/thing:3505166) | [ryosama](https://www.thingiverse.com/ryosama/designs) |

`neogeo.glb` comes from the STL file (`negeo_cartridge.stl`, sha256 `66d46988…57a267`). Placarr reoriented and centered it, dropped its vertex colors, recomputed normals, applied a shell material, darkened the front grooves and added a replaceable label fitted to the front recess and wrapped over the top edge. Rebuild it with `node scripts/build-neogeo-cartridge.mjs /path/to/negeo_cartridge.stl`. This work is based on "Neogeo cartridge" by ryosama, licensed under CC-BY-4.0.

`atari2600.glb` comes from [RetroXR](https://github.com/RetroXR/RetroXR/tree/main/RetroXR/imported-assets/carts/atari_2600) (`atari_2600_cart.glb`, sha256 `321f25c8…6a63a1`), which adapted Rusty Hardy's scene: the cartridge only, every game label removed (the front label kept as a blank `media_label` mesh), reoriented, shell meshes joined, decimated from 190,822 to 3,995 triangles. This work is based on "ATARI 2600" by Rusty Hardy, licensed under CC-BY-4.0.

| File | Platform | Source and changes | License |
| --- | --- | --- | --- |
| `famicom.glb` | Famicom | [Hakimba / Cartouche, Famicom meshes](https://github.com/Hakimba/cartouche/tree/6698c1314353d6d210e36b278a7344ad2ac665a2/app/carousel/media/famicom_cart). Converted Godot ArrayMesh resources to GLB and replaced the Godot shaders with glTF materials. | GPL-3.0 |
| `snes-us.glb` | Super Nintendo (North America) | [Hakimba / Cartouche, SNES US meshes](https://github.com/Hakimba/cartouche/tree/6698c1314353d6d210e36b278a7344ad2ac665a2/app/carousel/media/snes_us_cart). Converted Godot ArrayMesh resources to GLB and replaced the Godot shaders with glTF materials. | GPL-3.0 |
| `psvita.glb` | PlayStation Vita | [PS Vita Cart with PCBA Cut by banxian](https://sketchfab.com/3d-models/ps-vita-cart-with-pcba-cut-1414a76eff9343ceb292420601624a15), GLB supplied directly by its creator to the project owner. Placarr applied shell and contact materials and added a replaceable label fitted to the recess. | Used with the creator's permission; no attribution required |

Rebuild the PS Vita cartridge with `node scripts/build-psvita-cartridge.mjs "/path/to/PS Vita Cart with PCBA Cut.glb"`. The supplied source GLB has SHA-256 `c077557b653cec28eb4bbf4e87dc8863a1bb0e932651b9f4d3b45dd1b30e4186`.

The Cartouche source meshes and scene material settings are in the linked revision, under [Cartouche's GNU GPL v3](https://github.com/Hakimba/cartouche/blob/6698c1314353d6d210e36b278a7344ad2ac665a2/LICENSE). The conversion script is `scripts/export-cartouche-cartridges.gd`.
