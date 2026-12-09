import * as THREE from "three";
import type { ParsedSwc, RenderMode, SwcEdge, SwcNode } from "./types.ts";

const UP = new THREE.Vector3(0, 1, 0);

function buildTaperedFrustaGeometry(
  edges: SwcEdge[],
  radialSegments: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];

  const p0 = new THREE.Vector3();
  const p1 = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const mid = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const mat = new THREE.Matrix4();
  const normalMat = new THREE.Matrix3();
  const unitScale = new THREE.Vector3(1, 1, 1);
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  let vertexOffset = 0;

  for (const edge of edges) {
    p0.set(edge.parent.x, edge.parent.y, edge.parent.z);
    p1.set(edge.child.x, edge.child.y, edge.child.z);
    dir.subVectors(p1, p0);
    const length = dir.length();
    if (length < 1e-5) continue;

    dir.divideScalar(length);
    quat.setFromUnitVectors(UP, dir);
    mid.addVectors(p0, p1).multiplyScalar(0.5);
    mat.compose(mid, quat, unitScale);
    normalMat.getNormalMatrix(mat);

    // CylinderGeometry places radiusTop at +Y (child) and radiusBottom at -Y (parent).
    const cyl = new THREE.CylinderGeometry(
      edge.child.r,
      edge.parent.r,
      length,
      radialSegments,
      1,
      true
    );

    const posAttr = cyl.getAttribute("position");
    const normAttr = cyl.getAttribute("normal");
    const idxAttr = cyl.getIndex();

    for (let i = 0; i < posAttr.count; i += 1) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(mat);
      positions.push(v.x, v.y, v.z);

      n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      normals.push(n.x, n.y, n.z);
    }

    if (idxAttr) {
      for (let i = 0; i < idxAttr.count; i += 1) {
        indices.push(idxAttr.getX(i) + vertexOffset);
      }
    }

    vertexOffset += posAttr.count;
    cyl.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  merged.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  merged.setIndex(indices);
  merged.computeBoundingSphere();
  return merged;
}

function buildLineGeometry(edges: SwcEdge[]): THREE.BufferGeometry {
  const positions = new Float32Array(edges.length * 6);
  let offset = 0;
  for (const edge of edges) {
    positions[offset++] = edge.parent.x;
    positions[offset++] = edge.parent.y;
    positions[offset++] = edge.parent.z;
    positions[offset++] = edge.child.x;
    positions[offset++] = edge.child.y;
    positions[offset++] = edge.child.z;
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geom.computeBoundingSphere();
  return geom;
}

function buildSomaGroup(somaNodes: SwcNode[], colorHex: number): THREE.Group {
  const group = new THREE.Group();
  // Named as soma even when nodes are CNG roots (qa.somaProxy === "root").
  group.name = "soma";
  if (somaNodes.length === 0) return group;

  const sphere = new THREE.SphereGeometry(1, 16, 12);
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    roughness: 0.45,
    metalness: 0.05,
  });
  const mesh = new THREE.InstancedMesh(sphere, mat, somaNodes.length);
  const dummy = new THREE.Object3D();

  somaNodes.forEach((node, i) => {
    dummy.position.set(node.x, node.y, node.z);
    dummy.scale.setScalar(node.r);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });

  mesh.instanceMatrix.needsUpdate = true;
  group.add(mesh);
  return group;
}

export function buildNeuronSceneGroup(
  parsed: ParsedSwc,
  colors: Record<number, number>,
  mode: RenderMode,
  radialSegments: number
): { root: THREE.Group; byType: Map<number, THREE.Object3D> } {
  const root = new THREE.Group();
  const byType = new Map<number, THREE.Object3D>();

  // Soma spheres use the type-1 color whether nodes are true somas or root proxies.
  const somaGroup = buildSomaGroup(parsed.somaNodes, colors[1] ?? 0xf59e0b);
  if (somaGroup.children.length > 0) {
    root.add(somaGroup);
    byType.set(1, somaGroup);
  }

  const edgesByType = new Map<number, SwcEdge[]>();
  for (const edge of parsed.edges) {
    const list = edgesByType.get(edge.type) ?? [];
    list.push(edge);
    edgesByType.set(edge.type, list);
  }

  for (const [type, edges] of edgesByType.entries()) {
    const colorHex = colors[type] ?? 0x94a3b8;
    let obj: THREE.Object3D;

    if (mode === "lines") {
      const geom = buildLineGeometry(edges);
      const mat = new THREE.LineBasicMaterial({ color: colorHex });
      obj = new THREE.LineSegments(geom, mat);
    } else {
      const geom = buildTaperedFrustaGeometry(edges, radialSegments);
      const mat = new THREE.MeshStandardMaterial({
        color: colorHex,
        roughness: 0.5,
        metalness: 0.05,
      });
      obj = new THREE.Mesh(geom, mat);
    }

    obj.name = `compartment:${type}`;
    root.add(obj);
    byType.set(type, obj);
  }

  return { root, byType };
}
