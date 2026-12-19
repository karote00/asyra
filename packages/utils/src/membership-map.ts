/** Ordered bindings can be reused until a key or its associated object changes.
 * Track direct map edits as well as mutations through the owning facade. */
export class MembershipMap<K, V> extends Map<K, V> {
  private stamp = 0

  get revision() {
    return this.stamp
  }

  override set(key: K, value: V): this {
    this.stamp++

    return super.set(key, value)
  }

  override delete(key: K) {
    const deleted = super.delete(key)

    if (deleted) {
      this.stamp++
    }

    return deleted
  }

  override clear() {
    if (this.size) {
      this.stamp++
    }

    super.clear()
  }
}
