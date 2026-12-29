import type { HeroSkillNode } from '../../types';

export function buildSkillTreeEdgesSvg(tree: readonly HeroSkillNode[], unlockedSkills: readonly string[]): string {
  const edges: string[] = [];
  for (const node of tree) {
    for (const req of node.requires) {
      const parent = tree.find((t) => t.id === req);
      if (!parent) continue;
      const active = unlockedSkills.includes(req);
      edges.push(
        `<line x1="${parent.treeX}" y1="${parent.treeY}" x2="${node.treeX}" y2="${node.treeY}" class="az-tree-edge ${active ? 'az-on' : ''}" />`
      );
    }
  }
  return edges.join('');
}
