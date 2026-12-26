export function withInherited(own: object, inherited: object): object {
  return Object.assign(Object.create(inherited) as object, own);
}
