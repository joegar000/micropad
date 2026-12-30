export class DefaultMap<K, V> extends Map<K, V> {
  private readonly defaultFactory: (key: K) => V;

  constructor(defaultFactory: (key: K) => V, entries?: Iterable<readonly [K, V]> | null) {
    super(entries);
    this.defaultFactory = defaultFactory;
  }

  override get(key: K): V {
    if (!this.has(key)) {
      const value = this.defaultFactory(key);
      this.set(key, value);
      return value;
    }
    return super.get(key)!;
  }
}

