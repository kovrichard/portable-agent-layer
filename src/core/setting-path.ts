/** Reading and writing one value of a settings tree by its dotted key. */

export type SettingTree = Record<string, unknown>;

const isTree = (value: unknown): value is SettingTree =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function valueAt(data: unknown, key: string): unknown {
  return key
    .split(".")
    .reduce<unknown>((node, part) => (isTree(node) ? node[part] : undefined), data);
}

export function withValueAt(data: SettingTree, key: string, value: unknown): SettingTree {
  const [head, ...rest] = key.split(".");
  const child = isTree(data[head]) ? data[head] : {};

  return {
    ...data,
    [head]: rest.length === 0 ? value : withValueAt(child, rest.join("."), value),
  };
}
