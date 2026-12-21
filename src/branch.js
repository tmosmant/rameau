export function branchNeighbors(project, id, direction) {
  const members = new Set();
  for (const family of project.people.get(id).families) {
    if (direction === 'ancestors' && family.children.has(id)) {
      for (const parent of family.parents) members.add(parent);
    }
    if (direction === 'descendants' && family.parents.has(id)) {
      for (const partner of family.parents) members.add(partner);
      for (const child of family.children) members.add(child);
    }
  }
  members.delete(id);
  return members;
}

export function initialBranch(project, id) {
  const parents = branchNeighbors(project, id, 'ancestors');
  const visible = new Set([id, ...parents, ...branchNeighbors(project, id, 'descendants')]);
  for (const parent of parents) {
    for (const grandparent of branchNeighbors(project, parent, 'ancestors')) {
      visible.add(grandparent);
    }
  }
  return visible;
}

export function visibleBranch(project, visible) {
  const people = new Map([...visible].map(id => [id, { ...project.people.get(id), families: new Set() }]));
  const families = new Set();
  for (const person of people.values()) {
    for (const family of project.people.get(person.id).families) families.add(family);
  }
  for (const family of families) {
    const parents = new Set([...family.parents].filter(id => visible.has(id)));
    const children = new Set([...family.children].filter(id => visible.has(id)));
    if (!parents.size || parents.size + children.size < 2) continue;
    const branchFamily = { ...family, parents, children };
    for (const id of [...parents, ...children]) people.get(id).families.add(branchFamily);
  }
  return { people };
}
