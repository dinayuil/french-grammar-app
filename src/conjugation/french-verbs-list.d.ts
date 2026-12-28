declare module "french-verbs-list" {
  interface FrenchVerbsList {
    readonly firstGroup: readonly string[];
    readonly secondGroup: readonly string[];
    readonly thirdGroup: readonly string[];
    readonly all: readonly string[];
  }
  const verbs: FrenchVerbsList;
  export default verbs;
}
