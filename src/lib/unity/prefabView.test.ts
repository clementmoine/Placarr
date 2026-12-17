import { describe, expect, it } from "vitest";

import type { LoadedUnityFs } from "./loadUnityFs";
import { readPrefabView } from "./prefabView";

const pointer = (id: number, file = 0) => ({ m_FileID: file, m_PathID: id });
const v = (x: number, y: number, z: number, w?: number) => ({ x, y, z, w });

type Node = { id: number; name: string; parent?: number } & Record<
  string,
  unknown
>;

/** Un bundle réduit à ses arbres : `id` l'objet, `id + 100` son transform. */
function bundle(nodes: Node[], components: [number, number, object][]) {
  const objects: { classID: number; pathID: number; tree: object }[] = [];
  for (const { id, name, parent, ...local } of nodes) {
    objects.push({ classID: 1, pathID: id, tree: { m_Name: name } });
    objects.push({
      classID: 4,
      pathID: id + 100,
      tree: {
        m_GameObject: pointer(id),
        m_Father: pointer(parent ? parent + 100 : 0),
        m_Children: nodes
          .filter((n) => n.parent === id)
          .map((n) => pointer(n.id + 100)),
        m_LocalPosition: v(0, 0, 0),
        m_LocalRotation: v(0, 0, 0, 1),
        m_LocalScale: v(1, 1, 1),
        ...local,
      },
    });
  }
  components.forEach(([classID, owner, tree], i) =>
    objects.push({
      classID,
      pathID: 1000 + i,
      tree: { m_GameObject: pointer(owner), ...tree },
    }),
  );
  return {
    assetFiles: [
      {
        objects,
        getObjectUsingTreeJSON: (obj: object) =>
          (obj as { tree: Record<string, unknown> }).tree,
      },
    ],
    resourceBlobs: new Map(),
  } as unknown as LoadedUnityFs;
}

const half = Math.SQRT1_2;
const NODES: Node[] = [
  { id: 1, name: "View" },
  { id: 2, name: "Eye", parent: 1, m_LocalPosition: v(0, 5, 0) },
  {
    id: 3,
    name: "Holder",
    parent: 1,
    m_LocalPosition: v(0, 5, 6),
    m_LocalRotation: v(half, 0, 0, half),
    m_LocalScale: v(3, 3, 3),
  },
  { id: 4, name: "Face", parent: 3, m_LocalPosition: v(0, -0.1, 0) },
];
const CAMERA: [number, number, object] = [20, 2, { "field of view": 60 }];
const FILTER: [number, number, object] = [33, 4, { m_Mesh: pointer(77, 4) }];
const DECLARED = { root: "View", camera: "Eye", face: "Holder/Face" };

describe("readPrefabView", () => {
  it("cumule position, rotation et échelle le long de la chaîne", () => {
    const view = readPrefabView(bundle(NODES, [CAMERA, FILTER]), DECLARED)!;
    expect(view.camera).toMatchObject({ position: [0, 5, 0], fovDeg: 60 });
    expect(view.face.scale).toBe(3);
    // -0,1 sur Y, échelle 3, tourné de 90° autour de X : -0,3 sur Z.
    expect(view.face.position[1]).toBeCloseTo(5, 6);
    expect(view.face.position[2]).toBeCloseTo(5.7, 6);
    expect(view.mesh).toEqual({ fileId: 4, pathId: "77" });
  });

  it("ne rend rien quand un maillon manque ou reste ambigu", () => {
    const read = (nodes: Node[], parts = [CAMERA, FILTER]) =>
      readPrefabView(bundle(nodes, parts), DECLARED);
    expect(read(NODES.slice(0, 3))).toBeNull();
    expect(read(NODES, [CAMERA])).toBeNull();
    expect(
      read(NODES, [
        [20, 2, { "field of view": 60, orthographic: true }],
        FILTER,
      ]),
    ).toBeNull();
    expect(read([...NODES, { id: 5, name: "View" }])).toBeNull();
    expect(read([...NODES, { id: 5, name: "Face", parent: 3 }])).toBeNull();
  });
});
