export type KeyListState<T extends { id: string }> = {
  keys: T[];
  keysLoaded: boolean;
};

export function keysAfterCreate<T extends { id: string }>(state: KeyListState<T>, created: T): KeyListState<T> {
  if (!state.keysLoaded) {
    return { keys: state.keys, keysLoaded: false };
  }
  return {
    keys: [created, ...state.keys.filter((item) => item.id !== created.id)],
    keysLoaded: true,
  };
}
