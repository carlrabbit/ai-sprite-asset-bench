// Narrow typings for the Blockbench Desktop 5.2.x objects the adapter touches. The published
// `blockbench-types` lag the host and type much of this loosely, so the adapter depends on this
// small explicit surface instead of the ambient declarations. Everything here was verified against
// the installed host (see docs/ARCHITECTURE.md, "Native realization").

export interface Vec3Like {
  x: number;
  y: number;
  z: number;
  toArray(): number[];
  clone(): Vec3Like;
}
export interface QuatLike {
  x: number;
  y: number;
  z: number;
  w: number;
}
export interface SceneObject {
  matrixWorld: { elements: number[] };
  position: Vec3Like;
  quaternion: QuatLike;
  getWorldPosition(target: Vec3Like): Vec3Like;
  getWorldQuaternion(target: unknown): QuatLike;
  geometry?: {
    boundingBox: { min: Vec3Like; max: Vec3Like } | null;
    computeBoundingBox(): void;
  };
  updateMatrixWorld(force?: boolean): void;
}
export interface NativeNode {
  uuid: string;
  name: string;
  mesh: SceneObject;
  parent: NativeNode | "root";
  children?: NativeNode[];
  init(): this;
  addTo(parent?: NativeNode | "root"): this;
  remove(undo?: boolean): void;
}
export interface NativeGroup extends NativeNode {
  origin: [number, number, number];
  rotation: [number, number, number];
}
export interface NativeCube extends NativeNode {
  from: [number, number, number];
  to: [number, number, number];
  origin: [number, number, number];
  rotation: [number, number, number];
  faces: Record<string, { uv: number[]; texture: string | false | null }>;
}
export interface NativeLocator extends NativeNode {
  position: [number, number, number];
  rotation: [number, number, number];
}
export interface NativeNull extends NativeNode {
  position: [number, number, number];
  ik_source: string;
  ik_target: string;
  ik_pole: string;
  getWorldCenter(withAnimation?: boolean): Vec3Like;
}
export interface NativeTexture {
  uuid: string;
  name: string;
  width: number;
  height: number;
  img: HTMLImageElement;
  canvas: HTMLCanvasElement;
  fromDataURL(url: string): NativeTexture;
  add(undo?: boolean): NativeTexture;
}
export interface NativeCollection {
  uuid: string;
  name: string;
  children: string[];
  extend(data: { name?: string; children?: string[] }): NativeCollection;
  add(undo?: boolean): NativeCollection;
}
export interface NativeAnimator {
  keyframes: unknown[];
  addKeyframe(data: unknown): unknown;
  displayIK(sample?: boolean): unknown;
}
export interface NativeAnimation {
  uuid: string;
  animators: Record<string, NativeAnimator>;
  add(undo?: boolean): NativeAnimation;
  remove(undo?: boolean): void;
  getBoneAnimator(node: NativeNode): NativeAnimator | undefined;
}
export interface NativeProject {
  uuid: string;
  name: string;
  saved: boolean;
  save_path: string;
  format: { id: string };
  texture_width: number;
  texture_height: number;
  groups: NativeGroup[];
  elements: NativeNode[];
  textures: NativeTexture[];
  collections: NativeCollection[];
  /** Returns false when the project cannot become the selected one (locked, closed). */
  select(): boolean;
  close(force?: boolean): Promise<boolean> | boolean | undefined;
}

/** Constructors and statics reached through the host's globals. */
export interface HostApi {
  Group: new (data: Record<string, unknown>) => NativeGroup;
  Cube: new (data: Record<string, unknown>) => NativeCube;
  Locator: new (data: Record<string, unknown>) => NativeLocator;
  NullObject: new (data: Record<string, unknown>) => NativeNull;
  Texture: new (data: Record<string, unknown>) => NativeTexture;
  Collection: new (data: Record<string, unknown>) => NativeCollection;
  Animation: new (data: Record<string, unknown>) => NativeAnimation;
  NullObjectAnimator: {
    new (
      uuid: string,
      animation: NativeAnimation,
      name?: string,
    ): NativeAnimator;
    sortByIKDependencies(nulls: NativeNull[]): NativeNull[];
  };
  ModelProject: { all: NativeProject[] };
  Formats: Record<string, unknown>;
  Canvas: {
    scene: { updateMatrixWorld(force?: boolean): void };
    updateAllBones(): void;
    updateAll(): void;
  };
  Codecs: {
    project: {
      compile(options?: { bitmaps?: boolean; backup?: boolean }): string;
    };
  };
  Blockbench: {
    version: string;
    writeFile(
      path: string,
      options: { content: string },
      callback?: (path: string) => void,
    ): void;
    read(
      paths: string[],
      options: { errorbox?: boolean; readtype?: string },
      callback: (
        files: { name: string; path: string; content: string }[],
      ) => void,
    ): void;
    import(
      options: Record<string, unknown>,
      callback: (
        files: { name: string; path: string; content: string }[],
      ) => void,
    ): void;
  };
  THREE: {
    Vector3: new (x?: number, y?: number, z?: number) => Vec3Like;
    Euler: new (
      x?: number,
      y?: number,
      z?: number,
      order?: string,
    ) => {
      x: number;
      y: number;
      z: number;
      setFromQuaternion(
        q: QuatLike,
        order?: string,
      ): { x: number; y: number; z: number };
    };
    Quaternion: new () => QuatLike;
  };
  newProject(format: unknown): unknown;
  loadModelFile(file: { name: string; path: string; content: string }): void;
  getProject(): NativeProject | null;
}

/** Resolve the host API from the page's globals (a function so tests/types stay decoupled). */
export function hostApi(): HostApi {
  const g = globalThis as unknown as Record<string, unknown>;
  return {
    Group: g.Group,
    Cube: g.Cube,
    Locator: g.Locator,
    NullObject: g.NullObject,
    Texture: g.Texture,
    Collection: g.Collection,
    Animation: g.Animation,
    NullObjectAnimator: g.NullObjectAnimator,
    ModelProject: g.ModelProject,
    Formats: g.Formats,
    Canvas: g.Canvas,
    Codecs: g.Codecs,
    Blockbench: g.Blockbench,
    THREE: g.THREE,
    newProject: g.newProject,
    loadModelFile: g.loadModelFile,
    getProject: () => (g.Project as NativeProject | undefined) ?? null,
  } as unknown as HostApi;
}
